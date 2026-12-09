import { useEffect } from 'react';
import {
  CheckCircle2,
  Coins,
  ExternalLink,
  Gift,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import type { BlindBoxPreviewCandidate } from '../types';

/**
 * Thuộc tính cho Popup thông báo kết quả Vòng Quay May Mắn (cho phép chọn Quay Lại hoặc Chấp Nhận & Khóa Luôn).
 */
export interface SpinResultModalProps {
  open: boolean;
  candidate: BlindBoxPreviewCandidate | null;
  coinsBalance: number;
  rerollCount: number;
  maxRerolls: number;
  nextRerollCost: number | null;
  canRerollPool: boolean;
  busy: boolean;
  errorText: string | null;
  onAccept: () => void;
  onReroll: () => void;
  onMinimize: () => void;
}

/**
 * Popup thông báo kết quả sau khi kim Vòng Quay dừng lại: hiển thị đầy đủ hồ sơ đồng nghiệp vừa trúng
 * và cho phép người chơi quyết định "Quay Lại (Reroll)" bằng Xu hoặc "Chấp Nhận & Khóa Luôn" (người khác không chọn được nữa).
 */
export function SpinResultModal({
  open,
  candidate,
  coinsBalance,
  rerollCount,
  maxRerolls,
  nextRerollCost,
  canRerollPool,
  busy,
  errorText,
  onAccept,
  onReroll,
  onMinimize,
}: SpinResultModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onMinimize();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, busy, onMinimize]);

  if (!open || !candidate) return null;

  const slotCode = String(candidate.slotIndex).padStart(2, '0');
  const remainingRerolls = Math.max(0, maxRerolls - rerollCount);
  const insufficientCoins =
    nextRerollCost !== null && coinsBalance < nextRerollCost;
  const rerollDisabled =
    busy ||
    nextRerollCost === null ||
    !canRerollPool ||
    insufficientCoins;

  return (
    <div
      className="modal-backdrop"
      id="spin-result-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spin-result-modal-title"
    >
      <div
        className="modal-card"
        style={{
          maxWidth: '580px',
          width: '94vw',
          maxHeight: '90vh',
          overflowY: 'auto',
          border: '2px solid rgba(181, 18, 27, 0.28)',
          boxShadow: '0 22px 55px rgba(45, 22, 12, 0.35)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '12px',
          }}
        >
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                color: 'var(--burgundy)',
                fontWeight: 800,
                fontSize: '0.84rem',
                letterSpacing: '0.03em',
                textTransform: 'uppercase',
              }}
            >
              <Sparkles size={15} />
              <span>Kết Quả Vòng Quay May Mắn · Hồ sơ #{slotCode}</span>
            </div>
            <h3
              id="spin-result-modal-title"
              className="modal-title"
              style={{ fontSize: '1.45rem', marginTop: '4px' }}
            >
              Bạn vừa quay trúng: {candidate.name}
              {candidate.nickname ? ` (${candidate.nickname})` : ''}
            </h3>
          </div>

          <button
            type="button"
            className="btn btn-outline btn-sm"
            title="Tạm thu nhỏ để xem bảng sở thích hoặc mở thêm Tag lọc"
            disabled={busy}
            onClick={onMinimize}
            style={{ padding: '6px 8px', flexShrink: 0 }}
          >
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            marginBottom: '14px',
          }}
        >
          <span className="badge badge-success">
            <Coins size={12} />
            <span>Ví Xu hiện có: {coinsBalance} Xu</span>
          </span>
          <span className="badge badge-neutral">
            <span>Lượt Quay Lại còn: {remainingRerolls}/{maxRerolls}</span>
          </span>
        </div>

        <div
          style={{
            padding: '16px 18px',
            borderRadius: '12px',
            background: '#fffdf9',
            border: '1.5px solid rgba(20, 107, 83, 0.28)',
            marginBottom: '14px',
          }}
        >
          {candidate.hobbiesTags.length > 0 ? (
            <div style={{ marginBottom: '10px' }}>
              <div
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  color: 'var(--ink-soft, #5e5047)',
                  marginBottom: '6px',
                }}
              >
                Sở thích đã khai báo:
              </div>
              <div className="mini-tag-list">
                {candidate.hobbiesTags.map((tag) => (
                  <span key={tag} className="mini-tag">
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <p className="field-hint" style={{ marginBottom: '10px' }}>
              Đồng nghiệp này chưa chọn thẻ sở thích cụ thể.
            </p>
          )}

          {candidate.hobbiesNote && (
            <p style={{ fontSize: '0.92rem', marginBottom: '10px' }}>
              <strong>Chia sẻ thêm về gu cá nhân:</strong> {candidate.hobbiesNote}
            </p>
          )}

          {candidate.dislikes && (
            <div className="dislike-box" style={{ marginBottom: '10px' }}>
              <strong>Không thích / Cần tránh:</strong> {candidate.dislikes}
            </div>
          )}

          {candidate.wishlist.length > 0 ? (
            <div>
              <div
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  color: 'var(--ink-soft, #5e5047)',
                  marginBottom: '6px',
                }}
              >
                Danh sách gợi ý quà (Wishlist):
              </div>
              <ul className="wishlist-preview-list">
                {candidate.wishlist.map((w, idx) => (
                  <li key={idx} className="wishlist-preview-item">
                    <div className="wishlist-item-title">
                      <Gift size={14} className="wishlist-item-icon" />
                      <span>{w.title}</span>
                    </div>
                    {w.note && <div className="wishlist-item-note">{w.note}</div>}
                    {w.url && (
                      <a
                        href={w.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="wishlist-item-link"
                      >
                        <span>Xem link tham khảo</span>
                        <ExternalLink size={12} />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="field-hint">
              Chưa điền món quà cụ thể trong Wishlist — bạn có thể chọn quà bất ngờ dựa theo sở thích trên!
            </p>
          )}
        </div>

        <p className="field-hint" style={{ marginBottom: '14px' }}>
          Hãy quyết định: Bấm <strong>Chấp Nhận &amp; Khóa Luôn</strong> để chốt cứng người nhận này ngay lập tức (+50 Điểm &amp; +50 Xu — người khác sẽ không thể chọn được nữa), hoặc dùng Xu bấm <strong>Quay Lại</strong> để đổi sang người khác.
        </p>

        {errorText && (
          <div className="alert alert-error" style={{ marginBottom: '12px' }}>
            <span>{errorText}</span>
          </div>
        )}

        <div
          className="modal-actions"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <button
            type="button"
            id="modal-reroll-wheel-btn"
            className="btn btn-outline"
            disabled={rerollDisabled}
            onClick={onReroll}
            style={{ flex: '1 1 210px', justifyContent: 'center' }}
          >
            <RefreshCw size={16} />
            <span>
              {nextRerollCost === null
                ? `Đã hết lượt Quay Lại (${maxRerolls}/${maxRerolls})`
                : !canRerollPool
                  ? 'Chỉ còn 1 hồ sơ khớp lọc (Tắt bớt lọc để Quay lại)'
                  : insufficientCoins
                    ? `Quay Lại (-${nextRerollCost} Xu · Thiếu Xu)`
                    : `Quay Lại (-${nextRerollCost} Xu · Còn ${remainingRerolls} lượt)`}
            </span>
          </button>

          <button
            type="button"
            id="modal-accept-wheel-btn"
            className="btn btn-forest"
            disabled={busy}
            onClick={onAccept}
            style={{ flex: '1 1 230px', justifyContent: 'center' }}
          >
            <CheckCircle2 size={17} />
            <span>
              {busy
                ? 'Đang khóa cặp ghép...'
                : 'Chấp Nhận & Khóa Luôn (+50 Điểm & +50 Xu)'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
