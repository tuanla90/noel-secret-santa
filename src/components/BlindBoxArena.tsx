import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Gift,
  Lock,
  RefreshCw,
  Shuffle,
  Sparkles,
  Tag,
  Users,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type {
  BlindBoxArenaPayload,
  MePayload,
  WalletSummary,
} from '../types';

/**
 * Thuộc tính đầu vào cho Sàn Túi Mù & Đấu Giá Kín.
 */
export interface BlindBoxArenaProps {
  arena: BlindBoxArenaPayload;
  wallet: WalletSummary;
  hobbyOptions: string[];
  onMeUpdated: (payload: MePayload) => Promise<void>;
}

function SealedBoxSvg({ highlighted, settled }: { highlighted?: boolean; settled?: boolean }) {
  return (
    <svg
      width="34"
      height="34"
      viewBox="0 0 24 24"
      fill="none"
      stroke={
        settled ? '#8a8279' : highlighted ? 'var(--forest)' : 'var(--burgundy)'
      }
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M12 8v13" />
      <path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
      <path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5" />
    </svg>
  );
}

/**
 * Sàn 38 Túi Mù Giáng Sinh + Dùng Xu Lọc Tag + Reroll + Đấu Giá Kín & Vòng Chọn Bù 1-1.
 */
export function BlindBoxArena({
  arena,
  wallet,
  hobbyOptions,
  onMeUpdated,
}: BlindBoxArenaProps) {
  const [selectedFilterTag, setSelectedFilterTag] = useState('');
  const [activeFilterPill, setActiveFilterPill] = useState<string>('ALL');
  const [bidInput, setBidInput] = useState<string>(
    arena.myState.bidCoins !== null ? String(arena.myState.bidCoins) : '0'
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const { myState } = arena;
  const preview = myState.previewCandidate;
  const locked = myState.lockedCandidate;

  const handleBuyTagFilter = async () => {
    if (!selectedFilterTag || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.buyBlindBoxTagFilter(selectedFilterTag);
      await onMeUpdated(res);
      if (res.filterResult.matchedCount === 0 && !res.filterResult.alreadyOwned) {
        setFeedback({
          type: 'error',
          text: `Hiện không có Túi Mù trống nào có sở thích "${selectedFilterTag}" (Hệ thống KHÔNG trừ Xu của bạn!).`,
        });
      } else {
        setActiveFilterPill(selectedFilterTag);
        setFeedback({
          type: 'success',
          text: `Đã mở bộ lọc "${selectedFilterTag}" (-${res.filterResult.charged} Xu): tìm thấy ${res.filterResult.matchedCount} Túi Mù khớp gu!`,
        });
      }
      setSelectedFilterTag('');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể mua bộ lọc Tag.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleOpenOrRerollBox = async (slotIndex?: number, isReroll = false) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.openOrRerollBlindBox({ slotIndex, isReroll });
      await onMeUpdated(res);
      setFeedback({
        type: 'success',
        text: isReroll
          ? 'Đã Reroll mở Túi Mù mới! Hãy xem hồ sơ bên dưới trước khi bấm Chốt.'
          : 'Đã xé Túi Mù! Bạn có thể bấm Chốt mục tiêu này hoặc dùng Xu để Reroll sang túi khác.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể mở Túi Mù lúc này.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleLockTarget = async () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.lockBlindBoxTarget();
      await onMeUpdated(res);
      setFeedback({
        type: 'success',
        text: 'Đã chốt đăng ký mục tiêu Túi Mù (+50 Điểm & +50 Xu)! Chờ BTC mở phiên kết sổ / đấu giá.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể chốt mục tiêu.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitAuctionBid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const coins = Math.max(0, Math.trunc(Number(bidInput) || 0));
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.submitAuctionBid(coins);
      await onMeUpdated(res);
      setFeedback({
        type: 'success',
        text: `Đã ghi nhận mức cược đấu giá kín: ${coins} Xu! (Chỉ trừ Xu nếu bạn thắng phiên đấu giá).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể gửi giá đấu kín.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleFallbackClaim = async (slotIndex: number) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.claimFallbackBlindBox(slotIndex);
      await onMeUpdated(res);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể chọn Túi Mù này.',
      });
    } finally {
      setBusy(false);
    }
  };

  // Khi BTC chưa mở cả Túi Mù lẫn Đấu Giá / Chọn Bù
  if (!arena.blindBoxOpen && !arena.auctionOpen && !arena.fallbackOpen) {
    return (
      <div className="alert alert-warn" id="blind-box-closed-banner">
        <Lock size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
        <div>
          <strong>Sàn Túi Mù Secret Santa chưa mở:</strong> Hãy hoàn thiện thật đầy đủ tab{' '}
          <strong>Hồ sơ &amp; Wishlist</strong> trước để săn điểm Top hoàn thành sớm nhé! BTC sẽ thông báo trên group chat ngay khi mở Sàn Túi Mù.
        </div>
      </div>
    );
  }

  return (
    <div id="blind-box-arena">
      {feedback && (
        <div
          className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-error'}`}
          style={{ marginBottom: '16px' }}
        >
          <span>{feedback.text}</span>
        </div>
      )}

      {/* --- GIAO DIỆN ĐẤU GIÁ KÍN (NHỊP 2B) --- */}
      {arena.auctionOpen && !arena.auctionResolved && (
        <div
          className="guest-selector-card"
          style={{
            marginBottom: '20px',
            border: '2px solid rgba(181, 18, 27, 0.35)',
            background: '#fffaf5',
          }}
        >
          {myState.auctionOutcome === 'in_auction' && locked ? (
            <div>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  color: 'var(--burgundy)',
                  fontWeight: 800,
                  marginBottom: '8px',
                }}
              >
                <Sparkles size={17} />
                <span>PHIÊN ĐẤU GIÁ KÍN ĐANG MỞ — ĐỤNG HÀNG MỤC TIÊU!</span>
              </div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 800, marginBottom: '6px' }}>
                Đang có {locked.contenderCount || 2} Santa cùng muốn tặng quà cho{' '}
                <span style={{ color: 'var(--burgundy)' }}>{locked.name}</span>!
              </h3>
              <p className="field-hint" style={{ marginBottom: '14px' }}>
                Hãy đặt mức Xu đấu giá kín tối đa của bạn (Bạn đang có{' '}
                <strong>{wallet.coinsBalance} Xu</strong>). Ai đặt cao nhất sẽ thắng và trừ đúng số Xu đã đặt (hòa Xu ưu tiên người chốt sớm hơn ở Nhịp 2A).{' '}
                <strong>Nếu thua đấu giá, bạn KHÔNG mất một Xu nào</strong> và được chuyển sang Vòng Chọn Bù!
              </p>

              <form
                onSubmit={handleSubmitAuctionBid}
                style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}
              >
                <input
                  id="auction-bid-coins-input"
                  type="number"
                  min={0}
                  max={wallet.coinsBalance}
                  className="input"
                  style={{ maxWidth: '180px', fontWeight: 700 }}
                  value={bidInput}
                  onChange={(e) => setBidInput(e.target.value)}
                />
                <button
                  type="submit"
                  id="submit-sealed-bid-btn"
                  className="btn btn-primary"
                  disabled={busy}
                >
                  <span>
                    {myState.bidCoins !== null
                      ? `Cập nhật giá đấu (Hiện đặt: ${myState.bidCoins} Xu)`
                      : 'Gửi Giá Đấu Kín'}
                  </span>
                </button>
              </form>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <AlertTriangle size={18} style={{ color: 'var(--burgundy)', flexShrink: 0 }} />
              <span>
                Phiên Đấu Giá Kín đang diễn ra cho các mục tiêu có nhiều Santa trùng nhau. Vui lòng đợi BTC chốt phiên Đấu Giá để mở Vòng Chọn Bù 1-1!
              </span>
            </div>
          )}
        </div>
      )}

      {/* --- THÔNG BÁO VÒNG CHỌN BÙ 1-1 --- */}
      {arena.fallbackOpen && (
        <div className="alert alert-warn" style={{ marginBottom: '18px' }}>
          <Sparkles size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong>Vòng Chọn Bù 1-1 Đang Mở:</strong> Những Túi Mù đã có chủ sau phiên Đấu Giá được làm mờ (<strong>Đã chốt chủ - Disabled</strong>). Hãy bấm chọn bất kỳ Túi Mù còn trống nào bên dưới để khóa cứng 1-1 ngay lập tức!
          </div>
        </div>
      )}

      {/* --- THANH MUA BỘ LỌC TAG BẰNG XU (NHỊP 2A) --- */}
      {arena.blindBoxOpen && !locked && (
        <div
          className="guest-selector-card"
          style={{ marginBottom: '18px', padding: '16px 18px' }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
            }}
          >
            <div>
              <div style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Tag size={16} style={{ color: 'var(--forest)' }} />
                <span>Dùng Xu Lọc Túi Mù Hợp Gu (-{arena.filterTagCost} Xu / Tag)</span>
              </div>
              <p className="field-hint">
                Làm sáng những Túi Mù có sở thích bạn muốn mua quà (nếu không có túi trống nào khớp sẽ không trừ Xu).
              </p>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <select
                id="blind-box-tag-select"
                className="select"
                value={selectedFilterTag}
                onChange={(e) => setSelectedFilterTag(e.target.value)}
              >
                <option value="">-- Chọn Tag sở thích muốn tìm --</option>
                {hobbyOptions
                  .filter((t) => !myState.purchasedTags.includes(t))
                  .map((tag) => (
                    <option key={tag} value={tag}>
                      {tag} ({arena.filterTagCost} Xu)
                    </option>
                  ))}
              </select>
              <button
                type="button"
                id="buy-tag-filter-btn"
                className="btn btn-forest"
                disabled={!selectedFilterTag || busy}
                onClick={handleBuyTagFilter}
              >
                <span>Mở Bộ Lọc ({arena.filterTagCost} Xu)</span>
              </button>
            </div>
          </div>

          {myState.purchasedTags.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '12px' }}>
              <button
                type="button"
                className={`tag-toggle ${activeFilterPill === 'ALL' ? 'selected' : ''}`}
                onClick={() => setActiveFilterPill('ALL')}
              >
                Hiện tất cả 38 túi
              </button>
              {myState.purchasedTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={`tag-toggle ${activeFilterPill === tag ? 'selected' : ''}`}
                  onClick={() => setActiveFilterPill(tag)}
                >
                  Khớp: {tag}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* --- THẺ HỒ SƠ TÚI MÙ ĐANG MỞ XEM THỬ HOẶC ĐÃ CHỐT NHỊP 2A --- */}
      {arena.blindBoxOpen && (preview || locked) && (() => {
        const target = locked || preview;
        if (!target) return null;
        const isLocked2A = Boolean(locked);
        return (
          <div
            className="guest-selector-card"
            id="blind-box-preview-card"
            style={{
              marginBottom: '20px',
              border: '2px solid var(--forest)',
              background: '#f7fcf9',
            }}
          >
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
              <div>
                <span className="badge badge-success" style={{ marginBottom: '6px' }}>
                  <CheckCircle2 size={12} />
                  <span>
                    {isLocked2A
                      ? `Đã Chốt Mục Tiêu (Túi Mù #${String(target.slotIndex).padStart(2, '0')})`
                      : `Đang Xé Xem Thử Túi Mù #${String(target.slotIndex).padStart(2, '0')}`}
                  </span>
                </span>
                <h3 style={{ fontSize: '1.35rem', fontWeight: 800 }}>
                  {target.name}
                  {target.nickname ? ` (${target.nickname})` : ''}
                </h3>
              </div>

              {!isLocked2A ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                  {myState.nextRerollCost !== null && (
                    <button
                      type="button"
                      id="blind-box-reroll-random-btn"
                      className="btn btn-outline"
                      disabled={busy}
                      onClick={() => handleOpenOrRerollBox(undefined, true)}
                    >
                      <RefreshCw size={15} />
                      <span>
                        Reroll Túi Ngẫu Nhiên (-{myState.nextRerollCost} Xu · Còn{' '}
                        {myState.maxRerolls - myState.rerollCount} lượt)
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    id="blind-box-confirm-lock-btn"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={handleLockTarget}
                  >
                    <CheckCircle2 size={16} />
                    <span>Chốt Đăng Ký Mục Tiêu (+50 Điểm &amp; +50 Xu)</span>
                  </button>
                </div>
              ) : (
                <span className="badge badge-warn">
                  Đang có {target.contenderCount || 1} Santa đăng ký mục tiêu này
                </span>
              )}
            </div>

            {target.hobbiesTags.length > 0 && (
              <div className="mini-tag-list" style={{ marginBottom: '10px' }}>
                {target.hobbiesTags.map((t) => (
                  <span key={t} className="mini-tag">
                    {t}
                  </span>
                ))}
              </div>
            )}

            {target.hobbiesNote && (
              <p style={{ fontSize: '0.92rem', marginBottom: '8px' }}>
                <strong>Chia sẻ gu cá nhân:</strong> {target.hobbiesNote}
              </p>
            )}

            {target.dislikes && (
              <div className="dislike-box" style={{ marginBottom: '10px' }}>
                <strong>Điều không thích / cần tránh:</strong> {target.dislikes}
              </div>
            )}

            {target.wishlist.length > 0 && (
              <ul className="wishlist-preview-list">
                {target.wishlist.map((w, idx) => (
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
            )}
          </div>
        );
      })()}

      {/* --- LƯỚI 38 TÚI MÙ (TÚI ĐÃ CHỐT HIỆN DISABLED, KHÔNG BIẾN MẤT!) --- */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(215px, 1fr))',
          gap: '12px',
        }}
      >
        {arena.boxes
          .filter((box) =>
            activeFilterPill === 'ALL'
              ? true
              : box.matchedPurchasedTags.includes(activeFilterPill)
          )
          .map((box) => {
            const isMatched = box.matchedPurchasedTags.length > 0;
            const isCurrentOpen =
              (preview && preview.slotIndex === box.slotIndex) ||
              (locked && locked.slotIndex === box.slotIndex);

            const isDisabled =
              box.settled ||
              box.lockedByDeadlockGuard ||
              Boolean(locked) ||
              (arena.blindBoxOpen &&
                Boolean(preview) &&
                myState.nextRerollCost === null &&
                !isCurrentOpen) ||
              (!arena.blindBoxOpen && !arena.fallbackOpen);

            return (
              <div
                key={box.slotIndex}
                id={`blind-box-slot-${box.slotIndex}`}
                className="recipient-card"
                aria-disabled={box.settled || box.lockedByDeadlockGuard}
                style={{
                  padding: '14px',
                  opacity: box.settled || box.lockedByDeadlockGuard ? 0.56 : 1,
                  borderStyle: box.settled ? 'dashed' : 'solid',
                  borderColor: isCurrentOpen
                    ? 'var(--burgundy)'
                    : isMatched && !box.settled
                      ? 'var(--forest)'
                      : undefined,
                  background: box.settled
                    ? 'var(--snow-soft, #f6f3ee)'
                    : isMatched
                      ? 'rgba(20, 107, 83, 0.05)'
                      : undefined,
                }}
              >
                <div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      marginBottom: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <SealedBoxSvg highlighted={isMatched} settled={box.settled} />
                      <strong>{box.label}</strong>
                    </div>

                    {box.settled ? (
                      <span className="badge badge-neutral">
                        <Lock size={11} />
                        <span>Đã chốt chủ</span>
                      </span>
                    ) : box.lockedByDeadlockGuard ? (
                      <span className="badge badge-warn">
                        <Lock size={11} />
                        <span>Khóa lượt cuối</span>
                      </span>
                    ) : box.interestedCount > 0 ? (
                      <span className="badge badge-warn">
                        <Users size={11} />
                        <span>{box.interestedCount} Santa nhắm</span>
                      </span>
                    ) : (
                      <span className="badge badge-success">Còn trống</span>
                    )}
                  </div>

                  {!box.settled && box.matchedPurchasedTags.length > 0 && (
                    <div className="mini-tag-list" style={{ marginBottom: '10px' }}>
                      {box.matchedPurchasedTags.map((t) => (
                        <span key={t} className="mini-tag">
                          Khớp: {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {box.settled || box.lockedByDeadlockGuard ? (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ width: '100%', cursor: 'not-allowed' }}
                    disabled
                  >
                    <Lock size={14} />
                    <span>
                      {box.settled ? 'Đã có Santa chốt' : 'Khóa chống kẹt'}
                    </span>
                  </button>
                ) : arena.fallbackOpen ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ width: '100%' }}
                    disabled={busy || !box.canPickInFallback}
                    onClick={() => handleFallbackClaim(box.slotIndex)}
                  >
                    <Shuffle size={14} />
                    <span>Chọn Chốt Ngay 1-1</span>
                  </button>
                ) : isCurrentOpen ? (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ width: '100%' }}
                    disabled
                  >
                    <span>Đang mở túi này</span>
                  </button>
                ) : preview ? (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ width: '100%' }}
                    disabled={busy || isDisabled || myState.nextRerollCost === null}
                    onClick={() => handleOpenOrRerollBox(box.slotIndex, true)}
                  >
                    <RefreshCw size={14} />
                    <span>
                      {myState.nextRerollCost !== null
                        ? `Reroll sang túi này (-${myState.nextRerollCost} Xu)`
                        : 'Hết lượt Reroll'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-forest btn-sm"
                    style={{ width: '100%' }}
                    disabled={busy || isDisabled}
                    onClick={() => handleOpenOrRerollBox(box.slotIndex, false)}
                  >
                    <Gift size={14} />
                    <span>Xé Túi Mù (Miễn phí)</span>
                  </button>
                )}
              </div>
            );
          })}
      </div>
    </div>
  );
}
