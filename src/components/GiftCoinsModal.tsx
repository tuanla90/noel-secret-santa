import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Eye,
  EyeOff,
  Gift,
  Search,
  Send,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type { GuestPublicSummary, MePayload } from '../types';
import { matchesSearchQuery } from '../utils/text';

/**
 * Thuộc tính cho Popup Tặng Xu Chỉ Định giữa người chơi với nhau.
 */
export interface GiftCoinsModalProps {
  open: boolean;
  myGuestId: number;
  myCoinsBalance: number;
  mySantaRecipientId: number | null;
  guests: GuestPublicSummary[];
  onClose: () => void;
  onGifted: (payload: MePayload, summaryText: string) => Promise<void>;
}

const PRESET_AMOUNTS = [10, 20, 30, 50, 100];

/**
 * Hộp thoại cho phép người chơi trích Xu từ ví của mình tặng chỉ định cho bất kỳ đồng nghiệp nào
 * (chọn hiện tên hoặc tặng ẩn danh kèm lời chúc, không làm thay đổi Điểm Xếp Hạng của cả hai bên).
 */
export function GiftCoinsModal({
  open,
  myGuestId,
  myCoinsBalance,
  mySantaRecipientId,
  guests,
  onClose,
  onGifted,
}: GiftCoinsModalProps) {
  const [search, setSearch] = useState('');
  const [selectedRecipientId, setSelectedRecipientId] = useState<number | null>(
    null
  );
  const [amountInput, setAmountInput] = useState<string>('20');
  const [isAnonymous, setIsAnonymous] = useState<boolean>(false);
  const [message, setMessage] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, busy, onClose]);

  const colleagues = useMemo(
    () => guests.filter((g) => g.id !== myGuestId),
    [guests, myGuestId]
  );

  const filteredColleagues = useMemo(
    () =>
      colleagues.filter((g) =>
        matchesSearchQuery(search, g.name, g.nickname)
      ),
    [colleagues, search]
  );

  const selectedColleague = useMemo(
    () => colleagues.find((g) => g.id === selectedRecipientId) || null,
    [colleagues, selectedRecipientId]
  );

  if (!open) return null;

  const parsedAmount = Math.trunc(Number(amountInput) || 0);
  const validAmount = parsedAmount >= 1 && parsedAmount <= myCoinsBalance;
  const isPickingMySantaRecipient =
    mySantaRecipientId !== null && selectedRecipientId === mySantaRecipientId;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedColleague || !validAmount || busy) return;

    setBusy(true);
    setErrorText(null);
    try {
      const res = await api.giftCoinsToColleague({
        recipientId: selectedColleague.id,
        amount: parsedAmount,
        isAnonymous,
        message: message.trim(),
      });
      const summary = `Đã tặng ${res.giftResult.amount} Xu${
        res.giftResult.isAnonymous ? ' (chế độ ẩn danh)' : ''
      } cho ${res.giftResult.recipientName}! (Điểm Xếp Hạng của hai bên không thay đổi).`;
      setMessage('');
      await onGifted(res, summary);
      onClose();
    } catch (err) {
      setErrorText(
        err instanceof ApiError
          ? err.message
          : 'Không thể gửi tặng Xu lúc này. Vui lòng thử lại.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      id="gift-coins-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gift-coins-modal-title"
    >
      <div
        className="modal-card"
        style={{
          maxWidth: '610px',
          width: '94vw',
          maxHeight: '90vh',
          overflowY: 'auto',
          border: '2px solid rgba(20, 107, 83, 0.3)',
          boxShadow: '0 22px 55px rgba(45, 22, 12, 0.35)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '10px',
          }}
        >
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                color: 'var(--forest)',
                fontWeight: 800,
                fontSize: '0.83rem',
                textTransform: 'uppercase',
                letterSpacing: '0.03em',
              }}
            >
              <Coins size={15} />
              <span>Chia Sẻ Ví Xu Noel · Không Ảnh Hưởng Điểm Xếp Hạng</span>
            </div>
            <h3
              id="gift-coins-modal-title"
              className="modal-title"
              style={{ fontSize: '1.4rem', marginTop: '4px' }}
            >
              Tặng Xu Chỉ Định Cho Đồng Nghiệp
            </h3>
          </div>

          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={busy}
            onClick={onClose}
            style={{ padding: '6px 8px', flexShrink: 0 }}
          >
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            marginBottom: '14px',
          }}
        >
          <span className="badge badge-success">
            <Coins size={12} />
            <span>Số dư khả dụng của bạn: {myCoinsBalance} Xu</span>
          </span>

          {mySantaRecipientId !== null && (
            <button
              type="button"
              id="quick-select-my-santa-recipient-btn"
              className="btn btn-outline btn-sm"
              style={{ padding: '4px 10px', fontSize: '0.78rem' }}
              onClick={() => {
                setSelectedRecipientId(mySantaRecipientId);
                setIsAnonymous(true);
              }}
            >
              <Gift size={13} />
              <span>Chọn nhanh Người nhận Secret Santa của tôi (Ẩn danh)</span>
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="form-stack" style={{ gap: '14px' }}>
          {/* 1. Chọn đồng nghiệp chỉ định */}
          <div className="field">
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                marginBottom: '6px',
              }}
            >
              <label className="field-label" style={{ marginBottom: 0 }}>
                1. Chọn đồng nghiệp nhận Xu *
              </label>
              <div className="search-box">
                <Search size={14} className="search-box-icon" />
                <input
                  id="gift-coins-search-input"
                  type="text"
                  className="input"
                  style={{ padding: '6px 10px 6px 30px', fontSize: '0.85rem' }}
                  placeholder="Tìm tên đồng nghiệp..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div
              style={{
                maxHeight: '175px',
                overflowY: 'auto',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))',
                gap: '8px',
                padding: '8px',
                borderRadius: '12px',
                background: '#faf7f2',
                border: '1px solid rgba(120, 80, 40, 0.18)',
              }}
            >
              {filteredColleagues.map((g) => {
                const selected = selectedRecipientId === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    id={`gift-coins-target-${g.id}`}
                    onClick={() => setSelectedRecipientId(g.id)}
                    style={{
                      textAlign: 'left',
                      padding: '8px 10px',
                      borderRadius: '10px',
                      cursor: 'pointer',
                      border: selected
                        ? '2px solid var(--forest)'
                        : '1px solid rgba(120, 80, 40, 0.18)',
                      background: selected
                        ? 'rgba(20, 107, 83, 0.1)'
                        : '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '6px',
                    }}
                  >
                    <span
                      style={{
                        fontWeight: selected ? 800 : 600,
                        fontSize: '0.87rem',
                      }}
                    >
                      {g.name}
                      {g.nickname ? ` (${g.nickname})` : ''}
                    </span>
                    {selected && (
                      <CheckCircle2
                        size={14}
                        style={{ color: 'var(--forest)', flexShrink: 0 }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Nhập số Xu muốn tặng */}
          <div className="field">
            <label className="field-label" htmlFor="gift-coins-amount-input">
              2. Số Xu muốn tặng *
            </label>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <input
                id="gift-coins-amount-input"
                type="number"
                min={1}
                max={Math.max(1, myCoinsBalance)}
                className="input"
                style={{ width: '120px', fontWeight: 800 }}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                required
              />
              {PRESET_AMOUNTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`tag-toggle ${parsedAmount === preset ? 'selected' : ''}`}
                  disabled={myCoinsBalance < preset}
                  onClick={() => setAmountInput(String(preset))}
                >
                  +{preset} Xu
                </button>
              ))}
              {myCoinsBalance > 0 && (
                <button
                  type="button"
                  className="tag-toggle"
                  onClick={() => setAmountInput(String(myCoinsBalance))}
                >
                  Tối đa ({myCoinsBalance})
                </button>
              )}
            </div>
          </div>

          {/* 3. Chế độ hiển thị tên hoặc ẩn danh */}
          <div className="field">
            <span className="field-label">3. Chế độ hiển thị người tặng</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <button
                type="button"
                id="gift-coins-mode-named"
                className={`tag-toggle ${!isAnonymous ? 'selected' : ''}`}
                onClick={() => setIsAnonymous(false)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <Eye size={14} />
                <span>Hiện tên của tôi</span>
              </button>

              <button
                type="button"
                id="gift-coins-mode-anon"
                className={`tag-toggle ${isAnonymous ? 'selected' : ''}`}
                onClick={() => setIsAnonymous(true)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <EyeOff size={14} />
                <span>Tặng ẩn danh (giấu tên người gửi)</span>
              </button>
            </div>

            {isPickingMySantaRecipient && !isAnonymous && (
              <div className="alert alert-warn" style={{ marginTop: '8px' }}>
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>
                  <strong>Cảnh báo lộ danh tính:</strong> Đây chính là Người nhận Secret Santa của bạn! Bạn nên chọn{' '}
                  <strong>Tặng ẩn danh</strong> để không bị lộ tên Ông Già Noel nhé.
                </span>
              </div>
            )}
          </div>

          {/* 4. Lời nhắn kèm theo */}
          <div className="field">
            <label className="field-label" htmlFor="gift-coins-message-input">
              4. Lời nhắn gửi kèm (tùy chọn)
            </label>
            <input
              id="gift-coins-message-input"
              type="text"
              className="input"
              placeholder="Ví dụ: Tài trợ thêm Xu để mua vé Chỉ định nhé!"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={140}
            />
          </div>

          {errorText && (
            <div className="alert alert-error">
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
              className="btn btn-outline"
              disabled={busy}
              onClick={onClose}
            >
              <span>Đóng</span>
            </button>

            <button
              type="submit"
              id="confirm-gift-coins-btn"
              className="btn btn-forest"
              disabled={busy || !selectedColleague || !validAmount}
            >
              <Send size={16} />
              <span>
                {busy
                  ? 'Đang chuyển Xu...'
                  : selectedColleague
                    ? `Tặng ${validAmount ? parsedAmount : 0} Xu cho ${selectedColleague.name}`
                    : 'Chọn đồng nghiệp để tặng Xu'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
