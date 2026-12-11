import { useState } from 'react';
import { Lock, MessageCircleHeart, Send, Sparkles } from 'lucide-react';
import type {
  AnonymousLeaderboardTop10,
  GuestPublicSummary,
  MePayload,
  SecretHintPublic,
  WalletSummary,
  WhisperCardItem,
} from '../types';
import { GiftCoinsModal } from './GiftCoinsModal';
import { MessageToSantaModal } from './MessageToSantaModal';

/**
 * Thuộc tính cho Bảng Top 10 Ẩn Danh và Ví Điểm/Xu Cá Nhân.
 */
export interface LeaderboardBannerProps {
  leaderboard: AnonymousLeaderboardTop10;
  wallet?: WalletSummary | null;
  myGuestId?: number | null;
  mySantaRecipientId?: number | null;
  hasIncomingSanta?: boolean;
  messageToSantaCost?: number;
  lettersToMySanta?: WhisperCardItem[];
  guests?: GuestPublicSummary[];
  onMeUpdated?: (payload: MePayload) => Promise<void>;
  onHintsUpdated?: (hints: SecretHintPublic[]) => void;
}

function TrophyVectorIcon({ gold }: { gold?: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke={gold ? '#D99B00' : 'currentColor'}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  );
}

function CoinVectorIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#B57B00"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M14.5 9.5a3 3 0 0 0-5 2.5c0 2 5 1.5 5 4a3 3 0 0 1-5 1.5" />
      <path d="M12 6v2" />
      <path d="M12 16v2" />
    </svg>
  );
}

/**
 * Hiển thị Bảng Đua Top 10 Ông Già Noel Bí Ẩn (chỉ hiện Hạng #1..#10 và Điểm, ẩn Tên & ẩn Xu)
 * kèm Ví Điểm Xếp Hạng / Xu Noel / Lịch sử cá nhân cho người đang đăng nhập.
 */
export function LeaderboardBanner({
  leaderboard,
  wallet,
  myGuestId,
  mySantaRecipientId = null,
  hasIncomingSanta = false,
  messageToSantaCost = 25,
  lettersToMySanta = [],
  guests = [],
  onMeUpdated,
  onHintsUpdated,
}: LeaderboardBannerProps) {
  const [showHistory, setShowHistory] = useState(false);
  const [giftModalOpen, setGiftModalOpen] = useState(false);
  const [santaLetterModalOpen, setSantaLetterModalOpen] = useState(false);
  const [giftSuccessBanner, setGiftSuccessBanner] = useState<string | null>(
    null
  );

  return (
    <div style={{ marginBottom: '24px' }}>
      {wallet && (
        <div
          id="my-wallet-card"
          style={{
            background: 'linear-gradient(135deg, #fffdf8 0%, #fbf3e4 100%)',
            border: '1.5px solid rgba(217, 155, 0, 0.35)',
            borderRadius: '16px',
            padding: '16px 20px',
            marginBottom: '16px',
            boxShadow: '0 6px 20px rgba(120, 75, 20, 0.06)',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '14px',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '18px' }}>
              <div>
                <div
                  className="field-hint"
                  style={{ display: 'flex', alignItems: 'center', gap: '5px' }}
                >
                  <TrophyVectorIcon gold />
                  <span>Điểm Xếp Hạng (Chỉ tăng)</span>
                </div>
                <div
                  style={{
                    fontSize: '1.45rem',
                    fontWeight: 800,
                    color: 'var(--burgundy)',
                  }}
                >
                  {wallet.xpTotal.toLocaleString('vi-VN')} điểm
                </div>
              </div>

              <div
                style={{
                  borderLeft: '1px solid rgba(120, 80, 40, 0.16)',
                  paddingLeft: '18px',
                }}
              >
                <div
                  className="field-hint"
                  style={{ display: 'flex', alignItems: 'center', gap: '5px' }}
                >
                  <CoinVectorIcon />
                  <span>Ví Xu Noel (Để mua tính năng)</span>
                </div>
                <div
                  style={{
                    fontSize: '1.45rem',
                    fontWeight: 800,
                    color: 'var(--forest)',
                  }}
                >
                  {wallet.coinsBalance.toLocaleString('vi-VN')} Xu
                </div>
              </div>

              <div
                style={{
                  borderLeft: '1px solid rgba(120, 80, 40, 0.16)',
                  paddingLeft: '18px',
                }}
              >
                <div className="field-hint">Thứ hạng của riêng bạn</div>
                <div style={{ fontSize: '1.35rem', fontWeight: 800 }}>
                  {wallet.myRank
                    ? `Hạng #${wallet.myRank} / ${wallet.totalPlayers}`
                    : 'Chưa xếp hạng'}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {myGuestId && onMeUpdated && hasIncomingSanta && (
                <button
                  type="button"
                  id="open-message-to-santa-wallet-btn"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setGiftSuccessBanner(null);
                    setSantaLetterModalOpen(true);
                  }}
                >
                  <MessageCircleHeart size={14} />
                  <span>
                    Nhắn cho Santa của tôi (-{messageToSantaCost} Xu
                    {lettersToMySanta.length > 0
                      ? ` · ${lettersToMySanta.length}`
                      : ''}
                    )
                  </span>
                </button>
              )}

              {myGuestId && onMeUpdated && (
                <button
                  type="button"
                  id="open-gift-coins-modal-btn"
                  className="btn btn-forest btn-sm"
                  onClick={() => {
                    setGiftSuccessBanner(null);
                    setGiftModalOpen(true);
                  }}
                >
                  <Send size={14} />
                  <span>Tặng Xu đồng nghiệp</span>
                </button>
              )}

              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setShowHistory((v) => !v)}
              >
                {showHistory
                  ? 'Ẩn lịch sử Điểm & Xu'
                  : `Nhật ký Điểm & Xu (${wallet.transactions.length})`}
              </button>
            </div>
          </div>

          {giftSuccessBanner && (
            <div className="alert alert-success" style={{ marginTop: '12px' }}>
              <span>{giftSuccessBanner}</span>
            </div>
          )}

          {showHistory && (
            <div
              style={{
                marginTop: '14px',
                paddingTop: '12px',
                borderTop: '1px dashed rgba(120, 80, 40, 0.2)',
                maxHeight: '210px',
                overflowY: 'auto',
              }}
            >
              {wallet.transactions.length === 0 ? (
                <p className="field-hint">
                  Bạn chưa có giao dịch Điểm/Xu nào. Hãy hoàn thành Hồ sơ chuẩn (tối thiểu 3 sở thích + Chia sẻ thêm + Không thích) để nhận ngay gói thưởng đầu tiên!
                </p>
              ) : (
                <div style={{ display: 'grid', gap: '6px' }}>
                  {wallet.transactions.map((tx) => (
                    <div
                      key={tx.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '10px',
                        fontSize: '0.86rem',
                        padding: '6px 10px',
                        borderRadius: '8px',
                        background: 'rgba(255, 255, 255, 0.72)',
                      }}
                    >
                      <span>{tx.reason}</span>
                      <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {tx.xpDelta > 0 ? `+${tx.xpDelta} Điểm ` : ''}
                        {tx.coinsDelta > 0
                          ? `(+${tx.coinsDelta} Xu)`
                          : tx.coinsDelta < 0
                            ? `(${tx.coinsDelta} Xu)`
                            : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {wallet && myGuestId && onMeUpdated && (
        <>
          <GiftCoinsModal
            open={giftModalOpen}
            myGuestId={myGuestId}
            myCoinsBalance={wallet.coinsBalance}
            mySantaRecipientId={mySantaRecipientId}
            guests={guests}
            onClose={() => setGiftModalOpen(false)}
            onGifted={async (payload, summaryText) => {
              await onMeUpdated(payload);
              setGiftSuccessBanner(summaryText);
              setShowHistory(true);
            }}
          />

          <MessageToSantaModal
            open={santaLetterModalOpen}
            hasIncomingSanta={hasIncomingSanta}
            costCoins={messageToSantaCost}
            coinsBalance={wallet.coinsBalance}
            lettersToMySanta={lettersToMySanta}
            onClose={() => setSantaLetterModalOpen(false)}
            onSent={onMeUpdated}
            onHintsUpdated={onHintsUpdated}
          />
        </>
      )}

      {/* Bảng Top 10 Công Khai: Ẩn Tên & Ẩn Số Xu */}
      <div
        className="guest-selector-card"
        id="anonymous-top10-leaderboard"
        style={{ padding: '18px 20px' }}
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
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontWeight: 800,
                fontSize: '1.12rem',
              }}
            >
              <TrophyVectorIcon gold />
              <span>Bảng Đua Top 10 Santa Bí Ẩn</span>
            </div>
            <p className="field-hint" style={{ marginTop: '2px' }}>
              Ẩn danh tính &amp; số Xu để giữ bất ngờ tuyệt đối cho lễ trao giải — chỉ hiển thị mốc điểm chuẩn của Top 10!
            </p>
          </div>

          {leaderboard.frozen ? (
            <span className="badge badge-warn">
              <Lock size={12} />
              <span>Đã đóng băng điểm chờ trao giải</span>
            </span>
          ) : (
            <span className="badge badge-success">
              <Sparkles size={12} />
              <span>Cập nhật trực tiếp</span>
            </span>
          )}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(165px, 1fr))',
            gap: '8px',
          }}
        >
          {leaderboard.top10.map((entry) => {
            const isPodium = entry.rank <= 3;
            return (
              <div
                key={entry.rank}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '9px 12px',
                  borderRadius: '10px',
                  border: isPodium
                    ? '1.5px solid rgba(181, 18, 27, 0.35)'
                    : '1px solid rgba(120, 80, 50, 0.16)',
                  background: isPodium
                    ? 'rgba(181, 18, 27, 0.05)'
                    : 'rgba(255, 255, 255, 0.65)',
                }}
              >
                <span
                  style={{
                    fontWeight: 800,
                    color: isPodium ? 'var(--burgundy)' : 'var(--ink-primary)',
                  }}
                >
                  Hạng #{String(entry.rank).padStart(2, '0')}
                </span>
                <span style={{ fontWeight: 700 }}>
                  {entry.xp.toLocaleString('vi-VN')} điểm
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
