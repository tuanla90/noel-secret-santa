import { useMemo, useRef, useState } from 'react';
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
import { LuckyWheelGraphic, playWheelWinChime } from './LuckyWheelGraphic';
import { SpinResultModal } from './SpinResultModal';

/**
 * Thuộc tính đầu vào cho Vòng Quay May Mắn Lọc Sở Thích & Đấu Giá Kín.
 */
export interface BlindBoxArenaProps {
  arena: BlindBoxArenaPayload;
  wallet: WalletSummary;
  hobbyOptions: string[];
  onMeUpdated: (payload: MePayload) => Promise<void>;
}

/**
 * Màn hình Xem Danh Sách Sở Thích + Lọc Thu Nhỏ Vòng Quay + Quay Vòng Quay May Mắn + Đấu Giá Kín.
 */
export function BlindBoxArena({
  arena,
  wallet,
  hobbyOptions,
  onMeUpdated,
}: BlindBoxArenaProps) {
  const [selectedFilterTag, setSelectedFilterTag] = useState('');
  const [activeFilterTags, setActiveFilterTags] = useState<string[]>(() =>
    arena.myState.purchasedTags.slice(0, 1)
  );
  const [bidInput, setBidInput] = useState<string>(
    arena.myState.bidCoins !== null ? String(arena.myState.bidCoins) : '0'
  );

  const [wheelRotation, setWheelRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const spinBaseRef = useRef(0);

  const [resultModalOpen, setResultModalOpen] = useState<boolean>(() =>
    Boolean(
      arena.myState.previewCandidate && !arena.myState.lockedCandidate
    )
  );
  const [modalError, setModalError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const { myState } = arena;
  const preview = myState.previewCandidate;
  const locked = myState.lockedCandidate;

  // Đếm phân bố các sở thích trên toàn bộ hồ sơ còn trống để người chơi dễ chọn Tag lọc
  const tagCountsMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const box of arena.boxes) {
      if (box.settled) continue;
      for (const t of box.hobbiesTags) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return counts;
  }, [arena.boxes]);

  // Các Tag lọc hợp lệ đang bật (chỉ trong những Tag đã mở khóa bằng Xu)
  const effectiveActiveTags = useMemo(
    () => activeFilterTags.filter((t) => myState.purchasedTags.includes(t)),
    [activeFilterTags, myState.purchasedTags]
  );

  // Tập ứng viên nằm trong Vòng Quay May Mắn (khi bật lọc Tag sẽ giảm số người trong vòng quay!)
  const wheelSlices = useMemo(() => {
    return arena.boxes.filter((b) => {
      if (arena.fallbackOpen) {
        if (!b.canPickInFallback) return false;
      } else if (b.settled) {
        return false;
      }
      if (effectiveActiveTags.length === 0) return true;
      return effectiveActiveTags.every((tag) => b.hobbiesTags.includes(tag));
    });
  }, [arena.boxes, arena.fallbackOpen, effectiveActiveTags]);

  const wheelSlotSet = useMemo(
    () => new Set(wheelSlices.map((s) => s.slotIndex)),
    [wheelSlices]
  );

  const togglePurchasedFilterTag = (tag: string) => {
    if (spinning || busy) return;
    setActiveFilterTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleBuyTagFilter = async () => {
    if (!selectedFilterTag || busy || spinning) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.buyBlindBoxTagFilter(selectedFilterTag);
      await onMeUpdated(res);
      if (res.filterResult.matchedCount === 0 && !res.filterResult.alreadyOwned) {
        setFeedback({
          type: 'error',
          text: `Hiện không có hồ sơ trống nào có sở thích "${selectedFilterTag}" (Hệ thống KHÔNG trừ Xu của bạn!).`,
        });
      } else {
        setActiveFilterTags((prev) =>
          prev.includes(selectedFilterTag) ? prev : [...prev, selectedFilterTag]
        );
        setFeedback({
          type: 'success',
          text: `Đã mở lọc sở thích "${selectedFilterTag}" (-${res.filterResult.charged} Xu) — Vòng Quay đã thu gọn chỉ còn các ứng viên khớp gu!`,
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

  const animateWheelToSlot = async (winningSlotIndex: number) => {
    const count = wheelSlices.length;
    const idx = wheelSlices.findIndex((s) => s.slotIndex === winningSlotIndex);
    const sliceAngle = count > 0 ? 360 / count : 360;
    const targetSliceCenter = idx >= 0 ? (idx + 0.5) * sliceAngle : 0;
    // Kim cố định ở 0deg (12h), nên muốn tâm múi thắng dừng ở 0deg thì góc quay tổng mod 360 = (360 - targetSliceCenter)
    const desiredMod = (360 - (targetSliceCenter % 360)) % 360;
    const currentBase = spinBaseRef.current;
    const currentMod = ((currentBase % 360) + 360) % 360;
    const deltaMod = (desiredMod - currentMod + 360) % 360;
    const nextDeg = currentBase + 360 * 5 + deltaMod;

    spinBaseRef.current = nextDeg;
    setSpinning(true);
    setWheelRotation(nextDeg);

    await new Promise<void>((resolve) => {
      window.setTimeout(() => {
        resolve();
      }, 3350);
    });
    setSpinning(false);
    playWheelWinChime();
  };

  const handleSpinWheel = async (isReroll: boolean) => {
    if (busy || spinning || wheelSlices.length === 0) return;
    setBusy(true);
    setFeedback(null);
    setModalError(null);
    setResultModalOpen(false);
    try {
      const res = await api.openOrRerollBlindBox({
        isReroll,
        activeFilterTags: effectiveActiveTags,
      });
      const wonSlot =
        res.events.arena.myState.previewCandidate?.slotIndex ||
        wheelSlices[0].slotIndex;

      await animateWheelToSlot(wonSlot);
      await onMeUpdated(res);
      setResultModalOpen(true);
    } catch (err) {
      setSpinning(false);
      const msg =
        err instanceof ApiError ? err.message : 'Không thể quay lúc này.';
      if (isReroll && preview) {
        setModalError(msg);
        setResultModalOpen(true);
      } else {
        setFeedback({ type: 'error', text: msg });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptTarget = async () => {
    if (busy || spinning || !preview) return;
    setBusy(true);
    setFeedback(null);
    setModalError(null);
    try {
      if (arena.fallbackOpen) {
        const res = await api.claimFallbackBlindBox(preview.slotIndex);
        setResultModalOpen(false);
        await onMeUpdated(res);
      } else {
        const res = await api.lockBlindBoxTarget();
        setResultModalOpen(false);
        await onMeUpdated(res);
        setFeedback({
          type: 'success',
          text: 'Đã chấp nhận và chốt mục tiêu (+50 Điểm & +50 Xu)! Chờ BTC mở phiên kết sổ / đấu giá.',
        });
      }
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Không thể chốt mục tiêu.';
      setModalError(msg);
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

  if (!arena.blindBoxOpen && !arena.auctionOpen && !arena.fallbackOpen) {
    return (
      <div className="alert alert-warn" id="blind-box-closed-banner">
        <Lock size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
        <div>
          <strong>Vòng Quay Secret Santa chưa mở:</strong> Hãy hoàn thiện thật đầy đủ tab{' '}
          <strong>Hồ sơ &amp; Wishlist</strong> trước để săn điểm Top hoàn thành sớm nhé! BTC sẽ thông báo trên group chat ngay khi mở Vòng Quay.
        </div>
      </div>
    );
  }

  const totalUnsettledCount = arena.boxes.filter((b) => !b.settled).length;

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
                Đang có {locked.contenderCount || 2} Santa cùng quay trúng &amp; chốt{' '}
                <span style={{ color: 'var(--burgundy)' }}>{locked.name}</span>!
              </h3>
              <p className="field-hint" style={{ marginBottom: '14px' }}>
                Hãy đặt mức Xu đấu giá kín tối đa của bạn (Bạn đang có{' '}
                <strong>{wallet.coinsBalance} Xu</strong>). Ai đặt cao nhất sẽ thắng và trừ đúng số Xu đã đặt.{' '}
                <strong>Nếu thua đấu giá, bạn KHÔNG mất một Xu nào</strong> và được chuyển sang Vòng Quay Chọn Bù!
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
                Phiên Đấu Giá Kín đang diễn ra cho các mục tiêu trùng nhau. Vui lòng đợi BTC chốt phiên Đấu Giá!
              </span>
            </div>
          )}
        </div>
      )}

      {/* --- KHU VỰC 1: BỘ LỌC SỞ THÍCH THU NHỎ VÒNG QUAY --- */}
      {(arena.blindBoxOpen || arena.fallbackOpen) && !locked && (
        <div
          className="guest-selector-card"
          style={{ marginBottom: '20px', padding: '18px 20px' }}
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
                <span>
                  Lọc Sở Thích Thu Nhỏ Vòng Quay (-{arena.filterTagCost} Xu / Tag)
                </span>
              </div>
              <p className="field-hint">
                Xem trước sở thích của mọi người ở dưới, dùng Xu mở Tag lọc để{' '}
                <strong>loại bớt những người không hợp gu ra khỏi Vòng Quay</strong> (Đang có{' '}
                <strong>
                  {wheelSlices.length}/{totalUnsettledCount} người
                </strong>{' '}
                trên Vòng Quay).
              </p>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <select
                id="blind-box-tag-select"
                className="select"
                value={selectedFilterTag}
                onChange={(e) => setSelectedFilterTag(e.target.value)}
                disabled={spinning || busy}
              >
                <option value="">-- Chọn Tag sở thích để thu nhỏ Vòng Quay --</option>
                {hobbyOptions
                  .filter((t) => !myState.purchasedTags.includes(t))
                  .map((tag) => {
                    const cnt = tagCountsMap.get(tag) || 0;
                    return (
                      <option key={tag} value={tag}>
                        {tag} — {cnt} người có ({arena.filterTagCost} Xu)
                      </option>
                    );
                  })}
              </select>
              <button
                type="button"
                id="buy-tag-filter-btn"
                className="btn btn-forest"
                disabled={!selectedFilterTag || busy || spinning}
                onClick={handleBuyTagFilter}
              >
                <span>Lọc Vòng Quay (-{arena.filterTagCost} Xu)</span>
              </button>
            </div>
          </div>

          {myState.purchasedTags.length > 0 && (
            <div style={{ marginTop: '12px' }}>
              <span className="field-hint" style={{ display: 'block', marginBottom: '6px' }}>
                Bấm Bật / Tắt các Tag đã mở khóa để điều chỉnh số người trong Vòng Quay:
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <button
                  type="button"
                  className={`tag-toggle ${effectiveActiveTags.length === 0 ? 'selected' : ''}`}
                  onClick={() => setActiveFilterTags([])}
                  disabled={spinning}
                >
                  Đưa cả {totalUnsettledCount} người vào Vòng Quay
                </button>
                {myState.purchasedTags.map((tag) => {
                  const active = effectiveActiveTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      className={`tag-toggle ${active ? 'selected' : ''}`}
                      onClick={() => togglePurchasedFilterTag(tag)}
                      disabled={spinning}
                    >
                      {active ? `Đang lọc: ${tag}` : `Bật lọc: ${tag}`} (
                      {tagCountsMap.get(tag) || 0})
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* --- KHU VỰC 2: VÒNG QUAY MAY MẮN & KẾT QUẢ BẬT MÍ --- */}
      {(arena.blindBoxOpen || arena.fallbackOpen) && (
        <div
          className="guest-selector-card"
          style={{
            marginBottom: '22px',
            padding: '22px',
            background: 'linear-gradient(180deg, #fffdf9 0%, #fbf3e6 100%)',
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
              gap: '24px',
              alignItems: 'center',
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <LuckyWheelGraphic
                slices={wheelSlices}
                rotationDeg={wheelRotation}
                isSpinning={spinning}
                highlightedSlotIndex={
                  locked?.slotIndex || preview?.slotIndex || null
                }
              />

              <div style={{ marginTop: '18px' }}>
                {locked ? (
                  <span className="badge badge-success" style={{ fontSize: '0.92rem', padding: '8px 14px' }}>
                    <CheckCircle2 size={15} />
                    <span>Bạn đã chốt mục tiêu cho phiên này!</span>
                  </span>
                ) : !preview ? (
                  <button
                    type="button"
                    id="spin-lucky-wheel-btn"
                    className="btn btn-primary btn-lg"
                    disabled={busy || spinning || wheelSlices.length === 0}
                    onClick={() => handleSpinWheel(false)}
                  >
                    <Shuffle size={18} />
                    <span>
                      {spinning
                        ? 'Vòng Quay đang xoay...'
                        : arena.fallbackOpen
                          ? `QUAY VÒNG QUAY CHỌN BÙ (${wheelSlices.length} người)`
                          : `QUAY VÒNG QUAY MAY MẮN (${wheelSlices.length} người)`}
                    </span>
                  </button>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'center' }}>
                    <button
                      type="button"
                      id="reopen-spin-result-modal-btn"
                      className="btn btn-primary"
                      disabled={busy || spinning}
                      onClick={() => {
                        setModalError(null);
                        setResultModalOpen(true);
                      }}
                    >
                      <Sparkles size={16} />
                      <span>
                        Mở Popup Kết Quả ({preview.name}) — Chọn Reroll hoặc Chấp nhận
                      </span>
                    </button>
                    {myState.nextRerollCost !== null && (
                      <button
                        type="button"
                        id="reroll-lucky-wheel-btn"
                        className="btn btn-outline"
                        disabled={busy || spinning || wheelSlices.length <= 1}
                        onClick={() => handleSpinWheel(true)}
                      >
                        <RefreshCw size={15} />
                        <span>
                          {spinning
                            ? 'Đang quay lại...'
                            : `Quay Lại (-${myState.nextRerollCost} Xu · Còn ${
                                myState.maxRerolls - myState.rerollCount
                              } lượt)`}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      id="confirm-wheel-target-btn"
                      className="btn btn-forest"
                      disabled={busy || spinning}
                      onClick={handleAcceptTarget}
                    >
                      <CheckCircle2 size={16} />
                      <span>Chấp Nhận (+50 Điểm &amp; +50 Xu)</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Khung bên phải: Hồ sơ người vừa quay trúng (ẩn trong lúc bánh xe đang xoay!) */}
            <div>
              {spinning ? (
                <div
                  style={{
                    padding: '28px 20px',
                    borderRadius: '14px',
                    border: '2px dashed rgba(181, 18, 27, 0.3)',
                    textAlign: 'center',
                    background: '#fff',
                  }}
                >
                  <p className="section-kicker">Đang Quay Vòng Quay Bắc Cực</p>
                  <h3 style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '6px' }}>
                    Kim chỉ đang lướt qua {wheelSlices.length} hồ sơ...
                  </h3>
                  <p className="field-hint" style={{ marginTop: '6px' }}>
                    Đợi bánh xe dừng hẳn để bật mí danh tính người nhận quà của bạn nhé!
                  </p>
                </div>
              ) : locked || preview ? (
                (() => {
                  const target = locked || preview;
                  if (!target) return null;
                  return (
                    <div
                      id="wheel-winner-reveal-card"
                      style={{
                        padding: '18px 20px',
                        borderRadius: '14px',
                        border: '2px solid var(--forest)',
                        background: '#ffffff',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          justifyContent: 'space-between',
                          gap: '8px',
                          marginBottom: '8px',
                        }}
                      >
                        <span className="badge badge-success">
                          {locked
                            ? `Đã chốt Hồ sơ #${String(target.slotIndex).padStart(2, '0')}`
                            : `Quay trúng Hồ sơ #${String(target.slotIndex).padStart(2, '0')}`}
                        </span>
                        {locked && (
                          <span className="badge badge-warn">
                            {target.contenderCount || 1} Santa cùng chốt người này
                          </span>
                        )}
                      </div>

                      <h3 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: '8px' }}>
                        {target.name}
                        {target.nickname ? ` (${target.nickname})` : ''}
                      </h3>

                      <div className="mini-tag-list" style={{ marginBottom: '10px' }}>
                        {target.hobbiesTags.map((t) => (
                          <span key={t} className="mini-tag">
                            {t}
                          </span>
                        ))}
                      </div>

                      {target.hobbiesNote && (
                        <p style={{ fontSize: '0.9rem', marginBottom: '8px' }}>
                          <strong>Chia sẻ thêm:</strong> {target.hobbiesNote}
                        </p>
                      )}

                      {target.dislikes && (
                        <div className="dislike-box" style={{ marginBottom: '10px' }}>
                          <strong>Không thích / Cần tránh:</strong> {target.dislikes}
                        </div>
                      )}

                      {target.wishlist.length > 0 && (
                        <ul className="wishlist-preview-list">
                          {target.wishlist.map((w, i) => (
                            <li key={i} className="wishlist-preview-item">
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
                                  <span>Link gợi ý</span>
                                  <ExternalLink size={12} />
                                </a>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div
                  style={{
                    padding: '22px',
                    borderRadius: '14px',
                    border: '1.5px dashed rgba(120, 80, 40, 0.25)',
                    background: 'rgba(255,255,255,0.8)',
                  }}
                >
                  <h3 style={{ fontSize: '1.18rem', fontWeight: 800, marginBottom: '8px' }}>
                    Hướng dẫn săn Người Nhận hợp gu:
                  </h3>
                  <ol style={{ marginLeft: '18px', fontSize: '0.9rem', lineHeight: 1.65 }}>
                    <li>
                      Lướt xem <strong>Danh sách sở thích của 38 hồ sơ</strong> ở ngay bên dưới để biết mọi người trong phòng thích gì.
                    </li>
                    <li>
                      Nếu muốn thu hẹp phạm vi, dùng <strong>{arena.filterTagCost} Xu</strong> mua Tag lọc để loại bớt những người không hợp gu ra khỏi Vòng Quay.
                    </li>
                    <li>
                      Bấm <strong>QUAY VÒNG QUAY MAY MẮN</strong> để bật mí tên thật! Nếu chưa ưng vẫn có tối đa <strong>2 lượt Quay Lại bằng Xu</strong> trước khi bấm Chốt.
                    </li>
                  </ol>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* --- KHU VỰC 3: DANH SÁCH SỞ THÍCH CỦA TOÀN BỘ 38 HỒ SƠ (AI ĐÃ CHỐT HIỆN DISABLED) --- */}
      <div>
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
          <h3 style={{ fontSize: '1.15rem', fontWeight: 800 }}>
            Danh Sách Sở Thích Của Mọi Người ({wheelSlices.length} hồ sơ đang nằm trong Vòng Quay / {arena.boxes.length} tổng)
          </h3>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(235px, 1fr))',
            gap: '12px',
          }}
        >
          {arena.boxes.map((box) => {
            const inWheel = wheelSlotSet.has(box.slotIndex);
            const isDisabled = box.settled || box.lockedByDeadlockGuard;

            return (
              <div
                key={box.slotIndex}
                id={`hobby-profile-slot-${box.slotIndex}`}
                className="recipient-card"
                aria-disabled={isDisabled || !inWheel}
                style={{
                  padding: '14px',
                  opacity: isDisabled ? 0.52 : inWheel ? 1 : 0.45,
                  borderStyle: isDisabled || !inWheel ? 'dashed' : 'solid',
                  borderColor:
                    inWheel && effectiveActiveTags.length > 0
                      ? 'var(--forest)'
                      : undefined,
                  background: isDisabled
                    ? 'var(--snow-soft, #f5f2ed)'
                    : inWheel && effectiveActiveTags.length > 0
                      ? 'rgba(20, 107, 83, 0.05)'
                      : '#ffffff',
                }}
              >
                <div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '6px',
                      marginBottom: '8px',
                    }}
                  >
                    <strong>{box.label}</strong>

                    {box.settled ? (
                      <span className="badge badge-neutral">
                        <Lock size={11} />
                        <span>Đã chốt chủ (Disabled)</span>
                      </span>
                    ) : box.lockedByDeadlockGuard ? (
                      <span className="badge badge-warn">
                        <Lock size={11} />
                        <span>Khóa lượt cuối</span>
                      </span>
                    ) : !inWheel ? (
                      <span className="badge badge-neutral">Đã lọc khỏi vòng quay</span>
                    ) : box.interestedCount > 0 ? (
                      <span className="badge badge-warn">
                        <Users size={11} />
                        <span>{box.interestedCount} Santa nhắm</span>
                      </span>
                    ) : (
                      <span className="badge badge-success">Trong Vòng Quay</span>
                    )}
                  </div>

                  {box.hobbiesTags.length > 0 ? (
                    <div className="mini-tag-list" style={{ marginBottom: '8px' }}>
                      {box.hobbiesTags.map((tag) => (
                        <span
                          key={tag}
                          className="mini-tag"
                          style={
                            effectiveActiveTags.includes(tag)
                              ? {
                                  background: 'rgba(20, 107, 83, 0.18)',
                                  fontWeight: 700,
                                }
                              : undefined
                          }
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="field-hint" style={{ fontStyle: 'italic' }}>
                      Ứng viên này chưa khai báo sở thích.
                    </p>
                  )}

                  {box.hobbiesNote && (
                    <p
                      className="field-hint"
                      style={{
                        marginTop: '4px',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      Gu: {box.hobbiesNote}
                    </p>
                  )}
                </div>

                <div className="field-hint" style={{ marginTop: '8px', fontSize: '0.78rem' }}>
                  {box.wishlistCount > 0
                    ? `Có ${box.wishlistCount} món gợi ý trong Wishlist`
                    : 'Chưa ghi món cụ thể trong Wishlist'}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <SpinResultModal
        open={resultModalOpen && Boolean(preview) && !locked && !spinning}
        candidate={preview}
        isFallbackMode={arena.fallbackOpen}
        coinsBalance={wallet.coinsBalance}
        rerollCount={myState.rerollCount}
        maxRerolls={myState.maxRerolls}
        nextRerollCost={myState.nextRerollCost}
        canRerollPool={wheelSlices.length > 1}
        busy={busy}
        errorText={modalError}
        onAccept={handleAcceptTarget}
        onReroll={() => handleSpinWheel(true)}
        onMinimize={() => setResultModalOpen(false)}
      />
    </div>
  );
}
