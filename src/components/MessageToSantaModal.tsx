import { useEffect, useState } from 'react';
import { Coins, Lock, MessageCircleHeart, Send, X } from 'lucide-react';
import { api, ApiError } from '../api';
import type { MePayload, WhisperCardItem, WhisperCardTheme } from '../types';

/**
 * Thuộc tính cho Popup Tiêu Xu Gửi Tin Nhắn Trực Tiếp Đến Santa Của Mình.
 */
export interface MessageToSantaModalProps {
  open: boolean;
  hasIncomingSanta: boolean;
  costCoins: number;
  coinsBalance: number;
  lettersToMySanta: WhisperCardItem[];
  onClose: () => void;
  onSent: (payload: MePayload) => Promise<void>;
}

const CARD_THEMES: Record<
  WhisperCardTheme,
  { label: string; bg: string; border: string }
> = {
  warm_pine: {
    label: 'Rừng Thông Ấm',
    bg: '#f4fbf7',
    border: 'rgba(20, 107, 83, 0.35)',
  },
  crimson_wax: {
    label: 'Sáp Đỏ Bắc Cực',
    bg: '#fff6f6',
    border: 'rgba(181, 18, 27, 0.35)',
  },
  golden_star: {
    label: 'Ánh Sao Đêm Đông',
    bg: '#fffcf0',
    border: 'rgba(217, 155, 0, 0.45)',
  },
};

/**
 * Hộp thoại cho phép người chơi tiêu Xu để chủ động gửi thư nhắn trực tiếp tới Ông Già Noel đang chuẩn bị quà cho mình
 * (mà không cần biết Santa là ai), đồng thời xem lại các thư đã gửi và lời phản hồi ẩn danh từ Santa.
 */
export function MessageToSantaModal({
  open,
  hasIncomingSanta,
  costCoins,
  coinsBalance,
  lettersToMySanta,
  onClose,
  onSent,
}: MessageToSantaModalProps) {
  const [cardTheme, setCardTheme] = useState<WhisperCardTheme>('crimson_wax');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [successText, setSuccessText] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  const insufficientCoins = coinsBalance < costCoins;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim() || busy || !hasIncomingSanta || insufficientCoins) {
      return;
    }
    setBusy(true);
    setErrorText(null);
    setSuccessText(null);
    try {
      const res = await api.sendMessageToMySanta({
        cardTheme,
        message: message.trim(),
      });
      setMessage('');
      await onSent(res);
      setSuccessText(
        `Đã chuyển thư trực tiếp tới hộp thư riêng của Ông Già Noel đang tặng quà bạn (-${costCoins} Xu)!`
      );
    } catch (err) {
      setErrorText(
        err instanceof ApiError
          ? err.message
          : 'Không thể gửi thư tới Santa lúc này.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      id="message-to-santa-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="message-to-santa-modal-title"
    >
      <div
        className="modal-card"
        style={{
          maxWidth: '590px',
          width: '94vw',
          maxHeight: '90vh',
          overflowY: 'auto',
          border: '2px solid rgba(181, 18, 27, 0.3)',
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
                color: 'var(--burgundy)',
                fontWeight: 800,
                fontSize: '0.83rem',
                textTransform: 'uppercase',
                letterSpacing: '0.03em',
              }}
            >
              <MessageCircleHeart size={15} />
              <span>Bồ Câu Bắc Cực · Không Lộ Danh Tính Santa</span>
            </div>
            <h3
              id="message-to-santa-modal-title"
              className="modal-title"
              style={{ fontSize: '1.4rem', marginTop: '4px' }}
            >
              Gửi Tin Nhắn Đến Ông Già Noel Của Mình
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
            gap: '8px',
            marginBottom: '14px',
          }}
        >
          <span className="badge badge-warn">
            <Coins size={12} />
            <span>Phí gửi thư: -{costCoins} Xu / lượt</span>
          </span>
          <span
            className={
              insufficientCoins ? 'badge badge-danger' : 'badge badge-success'
            }
          >
            <Coins size={12} />
            <span>Ví của bạn: {coinsBalance} Xu</span>
          </span>
        </div>

        {!hasIncomingSanta ? (
          <div className="alert alert-warn" style={{ marginBottom: '14px' }}>
            <Lock size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>
              Hiện chưa có Ông Già Noel nào khóa chọn bạn — ngay khi vòng bốc thăm diễn ra và có Santa nhận tặng bạn, bạn có thể gửi thư trực tiếp tới người ấy tại đây!
            </span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="form-stack" style={{ gap: '12px' }}>
            <div className="field">
              <span className="field-label">Chọn màu phong bì</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {(Object.keys(CARD_THEMES) as WhisperCardTheme[]).map((th) => (
                  <button
                    key={th}
                    type="button"
                    className={`tag-toggle ${cardTheme === th ? 'selected' : ''}`}
                    onClick={() => setCardTheme(th)}
                  >
                    {CARD_THEMES[th].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="letter-to-santa-textarea">
                Nội dung nhắn gửi tới Ông Già Noel của bạn *
              </label>
              <textarea
                id="letter-to-santa-textarea"
                className="textarea"
                placeholder="Ví dụ: Santa ơi mình thích uống trà trái cây ít ngọt nhé, hoặc bật mí cho mình 1 chút gợi ý về bạn đi!"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={400}
              />
            </div>

            {errorText && (
              <div className="alert alert-error">
                <span>{errorText}</span>
              </div>
            )}
            {successText && (
              <div className="alert alert-success">
                <span>{successText}</span>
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
                id="confirm-send-letter-to-santa-btn"
                className="btn btn-primary"
                disabled={busy || insufficientCoins || !message.trim()}
              >
                <Send size={15} />
                <span>
                  {busy
                    ? 'Đang chuyển thư...'
                    : insufficientCoins
                      ? `Thiếu Xu (Cần ${costCoins} Xu)`
                      : `Gửi Thư Đến Santa Của Tôi (-${costCoins} Xu)`}
                </span>
              </button>
            </div>
          </form>
        )}

        {lettersToMySanta.length > 0 && (
          <div
            style={{
              marginTop: '18px',
              paddingTop: '14px',
              borderTop: '1px dashed rgba(120, 80, 40, 0.25)',
            }}
          >
            <strong style={{ fontSize: '0.92rem' }}>
              Thư bạn đã gửi cho Santa ({lettersToMySanta.length}):
            </strong>
            <div style={{ display: 'grid', gap: '10px', marginTop: '8px' }}>
              {lettersToMySanta.map((item) => (
                <div
                  key={item.id}
                  style={{
                    padding: '12px 14px',
                    borderRadius: '10px',
                    background: CARD_THEMES[item.cardTheme]?.bg || '#fff',
                    border: `1.5px solid ${CARD_THEMES[item.cardTheme]?.border || '#ddd'}`,
                    fontSize: '0.9rem',
                  }}
                >
                  <div>{item.message}</div>
                  {item.replyMessage ? (
                    <div
                      style={{
                        marginTop: '8px',
                        paddingTop: '8px',
                        borderTop: '1px dashed rgba(0, 0, 0, 0.14)',
                        color: 'var(--forest)',
                        fontWeight: 700,
                      }}
                    >
                      Ông Già Noel phản hồi: &ldquo;{item.replyMessage}&rdquo;
                    </div>
                  ) : (
                    <div className="field-hint" style={{ marginTop: '6px' }}>
                      Đang chờ Ông Già Noel của bạn hồi âm...
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
