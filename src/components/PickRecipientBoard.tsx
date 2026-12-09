import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Gift,
  Lock,
  Search,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type { EligiblePool, GuestProfile, MePayload, RecipientCandidate } from '../types';
import { matchesSearchQuery } from '../utils/text';

interface PickRecipientBoardProps {
  myProfile: GuestProfile;
  pool: EligiblePool;
  onClaimed: (payload: MePayload) => void;
  onGoToProfileTab: () => void;
}

const RSVP_BADGE: Record<string, { label: string; className: string }> = {
  attending: { label: 'Tham gia tiệc', className: 'badge badge-success' },
  remote_gift: { label: 'Gửi quà từ xa', className: 'badge badge-warn' },
  unsure: { label: 'Đang thu xếp', className: 'badge badge-neutral' },
  pending: { label: 'Chưa RSVP', className: 'badge badge-neutral' },
};

/**
 * Bảng chọn người nhận quà Secret Santa.
 * Những thành viên đã được Santa khác chọn vẫn hiển thị trên lưới ở trạng thái disabled (không biến mất).
 */
export function PickRecipientBoard({
  myProfile,
  pool,
  onClaimed,
  onGoToProfileTab,
}: PickRecipientBoardProps) {
  const [search, setSearch] = useState('');
  const [onlyWithWishlist, setOnlyWithWishlist] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<RecipientCandidate | null>(null);
  const [shufflingName, setShufflingName] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const allCandidates: RecipientCandidate[] = useMemo(() => {
    if (Array.isArray(pool.candidates) && pool.candidates.length > 0) {
      return pool.candidates;
    }
    return pool.eligible.map((g) => ({
      ...g,
      alreadyClaimed: false,
      lockedByDeadlockGuard: false,
      canPick: true,
    }));
  }, [pool.candidates, pool.eligible]);

  const filteredCandidates = useMemo(() => {
    return allCandidates.filter((g) => {
      if (onlyWithWishlist && !g.hasWishlist) return false;
      return matchesSearchQuery(
        search,
        g.name,
        g.nickname,
        ...g.hobbiesTags,
        ...g.wishlist.map((w) => w.title)
      );
    });
  }, [allCandidates, search, onlyWithWishlist]);

  const claimedCount = useMemo(
    () => allCandidates.filter((c) => c.alreadyClaimed).length,
    [allCandidates]
  );

  const handleManualConfirm = async () => {
    if (!confirmTarget || !confirmTarget.canPick) return;
    setError('');
    setSubmitting(true);
    try {
      const res = await api.claimRecipient({
        mode: 'manual',
        recipientId: confirmTarget.id,
      });
      setConfirmTarget(null);
      onClaimed(res);
    } catch (err) {
      setConfirmTarget(null);
      setError(
        err instanceof ApiError
          ? err.message
          : 'Không thể chốt người nhận lúc này. Vui lòng thử lại.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRandomPick = async () => {
    if (pool.eligible.length === 0 || submitting) return;
    setError('');
    setSubmitting(true);

    const names = pool.eligible.map((g) => g.name);
    let step = 0;
    const totalSteps = 10;
    await new Promise<void>((resolve) => {
      const interval = window.setInterval(() => {
        setShufflingName(names[step % names.length]);
        step += 1;
        if (step >= totalSteps) {
          window.clearInterval(interval);
          resolve();
        }
      }, 115);
    });

    try {
      const res = await api.claimRecipient({ mode: 'random' });
      setShufflingName(null);
      onClaimed(res);
    } catch (err) {
      setShufflingName(null);
      setError(
        err instanceof ApiError
          ? err.message
          : 'Có lỗi khi quay ngẫu nhiên. Vui lòng thử lại.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      {!myProfile.hasWishlist && (
        <div className="alert alert-warn" style={{ marginBottom: '18px' }}>
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong>Gợi ý nhỏ:</strong> Bạn chưa điền sở thích hay wishlist của mình. Bạn vẫn có thể chọn Secret Santa ngay bây giờ, hoặc{' '}
            <button
              type="button"
              className="btn-ghost"
              style={{
                border: 'none',
                padding: 0,
                textDecoration: 'underline',
                fontWeight: 700,
                color: 'inherit',
              }}
              onClick={onGoToProfileTab}
            >
              qua tab Hồ sơ điền bổ sung
            </button>{' '}
            để người tặng bạn dễ chuẩn bị quà nhé!
          </div>
        </div>
      )}

      {pool.deadlockGuardActive && (
        <div className="alert alert-warn" style={{ marginBottom: '18px' }}>
          <Sparkles size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            Chỉ còn bạn và 1 bạn nữa chưa chọn quà — hệ thống đã tự giữ lại đúng người hợp lệ cuối cùng để cả hai không bị kẹt tự chọn chính mình.
          </div>
        </div>
      )}

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: '18px' }}>
          <span>{error}</span>
        </div>
      )}

      <div className="random-hero-box">
        <div>
          <h3 className="random-hero-title">Muốn giữ bất ngờ trọn vẹn?</h3>
          <p className="field-hint" style={{ marginTop: '4px' }}>
            Còn <strong>{pool.eligible.length}</strong> người có thể chọn (đã có{' '}
            <strong>{claimedCount}</strong> người được Santa khác chọn). Chọn ngẫu nhiên hoặc xem wishlist bên dưới để chọn đích danh.
          </p>
        </div>
        <button
          type="button"
          id="random-pick-btn"
          className="btn btn-primary btn-lg"
          onClick={handleRandomPick}
          disabled={submitting || pool.eligible.length === 0}
        >
          <Shuffle size={18} />
          <span>Chọn Ngẫu Nhiên (Random)</span>
        </button>
      </div>

      <div className="pool-toolbar">
        <div className="search-box">
          <Search size={16} className="search-box-icon" />
          <input
            id="search-recipient-input"
            type="text"
            className="input"
            placeholder="Tìm theo tên hoặc món wishlist..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <label className="checkbox-inline">
          <input
            type="checkbox"
            checked={onlyWithWishlist}
            onChange={(e) => setOnlyWithWishlist(e.target.checked)}
          />
          <span>Chỉ hiện người đã có wishlist</span>
        </label>
      </div>

      {filteredCandidates.length === 0 ? (
        <div
          style={{
            padding: '28px 18px',
            textAlign: 'center',
            color: 'var(--ink-muted)',
            background: 'var(--snow-soft)',
            borderRadius: 'var(--radius-md)',
            border: '1.5px solid var(--border-soft)',
          }}
        >
          Không tìm thấy người nào khớp với bộ lọc hiện tại.
        </div>
      ) : (
        <div className="recipient-grid">
          {filteredCandidates.map((candidate) => {
            const rsvpMeta = RSVP_BADGE[candidate.rsvpStatus] || RSVP_BADGE.pending;
            const isDisabled = !candidate.canPick;
            return (
              <article
                key={candidate.id}
                className="recipient-card"
                id={`recipient-card-${candidate.id}`}
                aria-disabled={isDisabled}
                style={
                  isDisabled
                    ? {
                        opacity: 0.58,
                        background: 'var(--snow-soft, #f7f4ef)',
                        borderStyle: 'dashed',
                      }
                    : undefined
                }
              >
                <div>
                  <div className="recipient-card-head">
                    <div>
                      <h4 className="recipient-name">{candidate.name}</h4>
                      {candidate.nickname && (
                        <div className="guest-tile-nick">
                          Biệt danh: {candidate.nickname}
                        </div>
                      )}
                    </div>
                    {candidate.alreadyClaimed ? (
                      <span className="badge badge-neutral">
                        <Lock size={11} />
                        <span>Đã được chọn</span>
                      </span>
                    ) : candidate.lockedByDeadlockGuard ? (
                      <span className="badge badge-warn">
                        <Lock size={11} />
                        <span>Khóa chống kẹt</span>
                      </span>
                    ) : (
                      <span className={rsvpMeta.className}>{rsvpMeta.label}</span>
                    )}
                  </div>

                  {candidate.hobbiesTags.length > 0 && (
                    <div className="mini-tag-list">
                      {candidate.hobbiesTags.map((tag) => (
                        <span key={tag} className="mini-tag">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  {candidate.hobbiesNote && (
                    <p
                      style={{
                        marginTop: '10px',
                        fontSize: '0.88rem',
                        color: 'var(--ink-secondary)',
                      }}
                    >
                      {candidate.hobbiesNote}
                    </p>
                  )}

                  {candidate.wishlist.length > 0 ? (
                    <ul className="wishlist-preview-list">
                      {candidate.wishlist.map((item, idx) => (
                        <li key={idx} className="wishlist-preview-item">
                          <div className="wishlist-item-title">
                            <Gift
                              size={14}
                              className="wishlist-item-icon"
                              aria-hidden="true"
                            />
                            <span>{item.title}</span>
                          </div>
                          {item.note && (
                            <div className="wishlist-item-note">{item.note}</div>
                          )}
                          {item.url && (
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="wishlist-item-link"
                            >
                              <span>Xem link gợi ý</span>
                              <ExternalLink size={12} />
                            </a>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    !candidate.hobbiesNote &&
                    candidate.hobbiesTags.length === 0 && (
                      <p
                        style={{
                          marginTop: '12px',
                          fontSize: '0.86rem',
                          fontStyle: 'italic',
                          color: 'var(--ink-muted)',
                        }}
                      >
                        Bạn này chưa ghi wishlist — nếu chọn, bạn có thể nhắn gợi ý hoặc chờ họ cập nhật thêm nhé.
                      </p>
                    )
                  )}

                  {candidate.dislikes && (
                    <div className="dislike-box">
                      <strong>Tránh tặng:</strong> {candidate.dislikes}
                    </div>
                  )}
                </div>

                {candidate.canPick ? (
                  <button
                    type="button"
                    id={`pick-recipient-btn-${candidate.id}`}
                    className="btn btn-forest"
                    style={{ width: '100%' }}
                    onClick={() => setConfirmTarget(candidate)}
                    disabled={submitting}
                  >
                    <Gift size={16} />
                    <span>Chọn tặng {candidate.name}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    id={`pick-recipient-btn-${candidate.id}`}
                    className="btn btn-outline"
                    style={{
                      width: '100%',
                      cursor: 'not-allowed',
                      opacity: 0.85,
                    }}
                    disabled
                  >
                    <Lock size={15} />
                    <span>
                      {candidate.alreadyClaimed
                        ? 'Đã có Santa chọn'
                        : 'Tạm khóa chống kẹt lượt cuối'}
                    </span>
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Manual Pick Confirmation Modal */}
      {confirmTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-head">
              <h3 className="modal-title">Xác nhận chọn Secret Santa</h3>
            </div>
            <p style={{ color: 'var(--ink-secondary)' }}>
              Bạn chắc chắn muốn trở thành Secret Santa cho{' '}
              <strong style={{ color: 'var(--xmas-red)' }}>
                {confirmTarget.name}
              </strong>
              ?
            </p>
            <p
              style={{
                marginTop: '10px',
                fontSize: '0.88rem',
                color: 'var(--ink-muted)',
              }}
            >
              Sau khi xác nhận, hệ thống sẽ cấp cho bạn một <strong>Mã ID bí mật</strong> riêng để dán lên hộp quà và khóa cứng lượt chọn.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setConfirmTarget(null)}
                disabled={submitting}
              >
                Xem lại
              </button>
              <button
                type="button"
                id="confirm-manual-pick-btn"
                className="btn btn-primary"
                onClick={handleManualConfirm}
                disabled={submitting}
              >
                {submitting ? 'Đang khóa...' : `Chốt tặng ${confirmTarget.name}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Random Shuffle Animation Modal */}
      {shufflingName && (
        <div className="modal-backdrop" role="status" aria-live="polite">
          <div className="modal-card">
            <div className="shuffle-stage">
              <div className="shuffle-icon-box">
                <Gift size={32} />
              </div>
              <p className="section-kicker">Đang bốc thăm Secret Santa</p>
              <div className="shuffle-name-roll">{shufflingName}</div>
              <p className="field-hint" style={{ marginTop: '8px' }}>
                Đợi một nhịp nhé, món quà bí mật sắp tìm được chủ nhân...
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
