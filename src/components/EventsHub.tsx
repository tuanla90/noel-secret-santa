import { useMemo, useState } from 'react';
import {
  BookOpen,
  Coins,
  Gift,
  Globe,
  Lock,
  MessageCircleHeart,
  Send,
  Sparkles,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type {
  MePayload,
  MyEventsBundle,
  SecretAssignment,
  SecretHintPublic,
  WalletSummary,
  WhisperCardTheme,
} from '../types';
import { DetectiveAndFortunePanel } from './DetectiveAndFortunePanel';
import { MessageToSantaModal } from './MessageToSantaModal';

/**
 * Thuộc tính Trung Tâm Chuỗi Sự Kiện (chỉ hiển thị những sự kiện đã mở theo hiệu lệnh của BTC).
 */
export interface EventsHubProps {
  events: MyEventsBundle;
  wallet: WalletSummary;
  assignment: SecretAssignment | null;
  onGoToCabinetTab?: () => void;
  onOpenRules?: () => void;
  onMeUpdated: (payload: MePayload) => Promise<void>;
  onHintsUpdated: (hints: SecretHintPublic[]) => void;
}

const SUGAR_OPTIONS = ['0% đường', '30% đường', '50% đường', '70% đường', '100% đường'];
const ICE_OPTIONS = ['Đá bình thường', 'Ít đá', 'Không đá', 'Uống ấm / nóng'];

const CARD_THEME_STYLES: Record<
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

type SubTabKey = 'drink' | 'whisper' | 'fortune' | 'detective';

/**
 * Trung tâm các sự kiện tương tác đang mở: Đặt Nước (+Nâng cấp Ly VIP), Thiệp Thông Điệp 2 chiều (+Nhắn cho Santa),
 * Quẻ Bói Hợp Cạ và Phòng Thám Tử Đoán Santa (+Radar Loại Trừ Nhiễu).
 */
export function EventsHub({
  events,
  wallet,
  assignment,
  onGoToCabinetTab,
  onOpenRules,
  onMeUpdated,
  onHintsUpdated,
}: EventsHubProps) {
  const [subTab, setSubTab] = useState<SubTabKey>('drink');
  const [busy, setBusy] = useState(false);
  const [santaLetterModalOpen, setSantaLetterModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const existingDrink = events.drinkOrder.myOrder;
  const [drinkName, setDrinkName] = useState(
    existingDrink?.drinkName || events.drinkOrder.menuItems[0] || ''
  );
  const [sugarLevel, setSugarLevel] = useState(
    existingDrink?.sugarLevel || '50% đường'
  );
  const [iceLevel, setIceLevel] = useState(
    existingDrink?.iceLevel || 'Đá bình thường'
  );
  const [toppingNote, setToppingNote] = useState(existingDrink?.toppingNote || '');
  const [cupMessage, setCupMessage] = useState(existingDrink?.cupMessage || '');
  const [upgradeVip, setUpgradeVip] = useState<boolean>(
    Boolean(existingDrink?.isVip)
  );

  const [cardTheme, setCardTheme] = useState<WhisperCardTheme>('warm_pine');
  const [whisperAlias, setWhisperAlias] = useState('Ông Già Noel Bí Mật');
  const [whisperText, setWhisperText] = useState('');
  const [shareToWall, setShareToWall] = useState(true);
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [santaReplyDrafts, setSantaReplyDrafts] = useState<
    Record<number, string>
  >({});

  const visibleTabs = useMemo(() => {
    const list: Array<{ key: SubTabKey; label: string }> = [];
    if (
      events.drinkOrder.open ||
      Boolean(events.drinkOrder.myOrder) ||
      events.drinkOrder.incomingDrink.isVip
    ) {
      list.push({
        key: 'drink',
        label: 'Đặt Nước Hợp Gu',
      });
    }
    const inboxTotal =
      events.whispers.inbox.length + events.whispers.lettersFromMyRecipient.length;
    if (
      events.whispers.open ||
      inboxTotal > 0 ||
      events.whispers.sent.length > 0 ||
      events.whispers.lettersToMySanta.length > 0
    ) {
      list.push({
        key: 'whisper',
        label: `Thiệp Thông Điệp & Hộp Thư (${inboxTotal})`,
      });
    }
    if (events.detective.fortuneOpen || events.detective.fortuneDrawn) {
      list.push({
        key: 'fortune',
        label: 'Quẻ Bói Hợp Cạ',
      });
    }
    if (events.detective.guessOpen || events.detective.scored) {
      list.push({
        key: 'detective',
        label: events.detective.scored
          ? 'Đoán Santa (Đã chấm)'
          : 'Phòng Thám Tử Đoán Santa',
      });
    }
    return list;
  }, [events]);

  const activeSubTab: SubTabKey | null = useMemo(() => {
    if (visibleTabs.length === 0) return null;
    return visibleTabs.some((t) => t.key === subTab)
      ? subTab
      : visibleTabs[0].key;
  }, [visibleTabs, subTab]);

  const handleDrinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!drinkName || busy) return;
    setBusy(true);
    setFeedback(null);
    const wasAlreadyVip = Boolean(existingDrink?.isVip);
    const willUpgradeNow = upgradeVip && !wasAlreadyVip;
    try {
      const res = await api.submitDrinkOrder({
        drinkName,
        sugarLevel,
        iceLevel,
        toppingNote,
        cupMessage,
        upgradeVip,
      });
      await onMeUpdated(res);
      setFeedback({
        type: 'success',
        text: willUpgradeNow
          ? `Đã chốt đơn nước & nâng cấp Ly Nước VIP (-${events.drinkOrder.vipUpgradeCost} Xu) cho Người nhận bí mật!`
          : 'Đã chốt đơn nước hợp gu cho Người nhận bí mật (+100 Điểm & +100 Xu cho lần đầu)!',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể lưu đơn đặt nước.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSendWhisper = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whisperText.trim() || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.sendSecretWhisper({
        cardTheme,
        alias: whisperAlias,
        message: whisperText,
        shareToWall,
      });
      onHintsUpdated(res.hints);
      await onMeUpdated(res);
      setWhisperText('');
      setFeedback({
        type: 'success',
        text: 'Đã gửi Thiệp Thông Điệp vào hộp thư mật của người nhận (+80 Điểm & +80 Xu lần đầu)!',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể gửi thiệp.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleReplyWhisper = async (id: number) => {
    const msg = (replyDrafts[id] || '').trim();
    if (!msg || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.replySecretWhisper(id, msg);
      await onMeUpdated(res);
      setReplyDrafts((prev) => ({ ...prev, [id]: '' }));
      setFeedback({
        type: 'success',
        text: 'Đã gửi hồi âm ẩn danh tới Ông Già Noel của bạn (+40 Điểm & +40 Xu lần đầu)!',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể gửi hồi âm.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleReplyRecipientLetter = async (id: number) => {
    const msg = (santaReplyDrafts[id] || '').trim();
    if (!msg || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.replyRecipientLetterAsSanta(id, msg);
      await onMeUpdated(res);
      setSantaReplyDrafts((prev) => ({ ...prev, [id]: '' }));
      setFeedback({
        type: 'success',
        text: 'Đã gửi phản hồi ẩn danh cho Người nhận quà của bạn!',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể gửi phản hồi.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div id="events-hub">
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px',
          marginBottom: '18px',
        }}
      >
        {visibleTabs.map((tab, idx) => (
          <button
            key={tab.key}
            type="button"
            className={`btn ${activeSubTab === tab.key ? 'btn-primary' : 'btn-outline'} btn-sm`}
            onClick={() => {
              setSubTab(tab.key);
              setFeedback(null);
            }}
          >
            <span>
              {idx + 1}. {tab.label}
            </span>
          </button>
        ))}

        {events.whispers.hasIncomingSanta && (
          <button
            type="button"
            id="events-hub-message-santa-btn"
            className="btn btn-outline btn-sm"
            onClick={() => setSantaLetterModalOpen(true)}
          >
            <MessageCircleHeart size={14} />
            <span>
              Nhắn thư cho Santa của tôi (-{events.whispers.messageToSantaCost} Xu)
            </span>
          </button>
        )}

        {onGoToCabinetTab && (
          <button
            type="button"
            className="btn btn-forest btn-sm"
            onClick={onGoToCabinetTab}
          >
            <span>Kê khai Tủ Quà Noel (+100 / +80 / +50 Điểm &amp; Xu)</span>
          </button>
        )}

        {onOpenRules && (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={onOpenRules}
          >
            <BookOpen size={14} />
            <span>Xem Thể Lệ Event</span>
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-error'}`}
          style={{ marginBottom: '16px' }}
        >
          <span>{feedback.text}</span>
        </div>
      )}

      {!activeSubTab && (
        <div
          className="guest-selector-card"
          style={{ textAlign: 'center', padding: '32px 20px' }}
        >
          <Lock
            size={26}
            style={{ color: 'var(--burgundy)', margin: '0 auto 10px' }}
          />
          <h3 style={{ fontSize: '1.2rem', fontWeight: 800, marginBottom: '6px' }}>
            Các sự kiện tiếp theo đang được Ban Tổ Chức niêm phong
          </h3>
          <p className="field-hint" style={{ maxWidth: '520px', margin: '0 auto' }}>
            Ngay khi BTC mở cổng sự kiện mới trên hệ thống, khu vực tương tác và thể lệ của sự kiện đó sẽ xuất hiện tại đây!
          </p>
        </div>
      )}

      {/* --- EVENT ĐẶT NƯỚC HỢP GU (+ NÂNG CẤP LY NƯỚC VIP) --- */}
      {activeSubTab === 'drink' && (
        <div className="guest-selector-card">
          {events.drinkOrder.incomingDrink.isVip && (
            <div
              id="incoming-vip-drink-banner"
              style={{
                padding: '12px 16px',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #fffdf0 0%, #fdedc6 100%)',
                border: '1.5px solid rgba(217, 155, 0, 0.5)',
                marginBottom: '16px',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              <Sparkles size={18} style={{ color: '#B57B00', flexShrink: 0 }} />
              <span style={{ fontSize: '0.92rem', fontWeight: 700 }}>
                Tin vui từ Bắc Cực: Ông Già Noel của bạn vừa chi{' '}
                {events.drinkOrder.vipUpgradeCost} Xu cá nhân để nâng cấp{' '}
                <strong style={{ color: 'var(--burgundy)' }}>
                  Ly Nước VIP (Full Topping / Upsize)
                </strong>{' '}
                dành tặng riêng bạn!
              </span>
            </div>
          )}

          <h3 style={{ fontSize: '1.25rem', fontWeight: 800, marginBottom: '6px' }}>
            Event Đặt Nước Hợp Gu (+100 Điểm &amp; +100 Xu)
          </h3>
          <p className="field-hint" style={{ marginBottom: '16px' }}>
            Quán hôm nay: <strong>{events.drinkOrder.shopName || 'BTC đang cập nhật'}</strong> ·
            Đặt bí mật 1 ly nước hợp gu cho Người nhận của bạn (BTC xuất đơn sẽ không thấy tên người đặt!).
          </p>

          {!assignment ? (
            <div className="alert alert-warn">
              <Lock size={17} />
              <span>Bạn cần chốt xong Người nhận Secret Santa trước khi tham gia đặt nước.</span>
            </div>
          ) : (
            <>
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  background: 'rgba(20, 107, 83, 0.06)',
                  marginBottom: '16px',
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: '4px' }}>
                  Hồ sơ vị giác của {assignment.recipient.name}:
                </div>
                <div style={{ fontSize: '0.88rem' }}>
                  <strong>Sở thích:</strong>{' '}
                  {assignment.recipient.hobbiesTags.join(', ') || 'Chưa ghi'}
                </div>
                {assignment.recipient.hobbiesNote && (
                  <div style={{ fontSize: '0.88rem', marginTop: '3px' }}>
                    <strong>Chia sẻ thêm:</strong> {assignment.recipient.hobbiesNote}
                  </div>
                )}
                {assignment.recipient.dislikes && (
                  <div
                    style={{
                      fontSize: '0.88rem',
                      marginTop: '3px',
                      color: 'var(--burgundy)',
                    }}
                  >
                    <strong>Tránh / Không thích:</strong> {assignment.recipient.dislikes}
                  </div>
                )}
              </div>

              {!events.drinkOrder.open ? (
                <div className="alert alert-warn">
                  <Lock size={17} />
                  <span>
                    Cổng đặt nước hiện đã khép lại.{' '}
                    {existingDrink
                      ? `Đơn bạn đã lưu: ${existingDrink.drinkName} (${existingDrink.sugarLevel}, ${existingDrink.iceLevel}${existingDrink.isVip ? ' · Ly VIP' : ''}).`
                      : ''}
                  </span>
                </div>
              ) : (
                <form onSubmit={handleDrinkSubmit} className="form-stack">
                  <div className="field">
                    <label className="field-label" htmlFor="drink-menu-select">
                      Chọn món nước trong Menu BTC *
                    </label>
                    <select
                      id="drink-menu-select"
                      className="select"
                      value={drinkName}
                      onChange={(e) => setDrinkName(e.target.value)}
                      required
                    >
                      <option value="">-- Chọn món nước --</option>
                      {events.drinkOrder.menuItems.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-row-2">
                    <div className="field">
                      <label className="field-label" htmlFor="drink-sugar-select">
                        Mức đường
                      </label>
                      <select
                        id="drink-sugar-select"
                        className="select"
                        value={sugarLevel}
                        onChange={(e) => setSugarLevel(e.target.value)}
                      >
                        {SUGAR_OPTIONS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label className="field-label" htmlFor="drink-ice-select">
                        Mức đá / Nhiệt độ
                      </label>
                      <select
                        id="drink-ice-select"
                        className="select"
                        value={iceLevel}
                        onChange={(e) => setIceLevel(e.target.value)}
                      >
                        {ICE_OPTIONS.map((i) => (
                          <option key={i} value={i}>
                            {i}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="drink-topping-input">
                      Topping / Ghi chú thêm cho quán (tùy chọn)
                    </label>
                    <input
                      id="drink-topping-input"
                      type="text"
                      className="input"
                      placeholder="Ví dụ: Thêm trân châu trắng, ít kem cheese..."
                      value={toppingNote}
                      onChange={(e) => setToppingNote(e.target.value)}
                      maxLength={160}
                    />
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="drink-cup-msg">
                      Lời nhắn ẩn danh dán trên ly nước
                    </label>
                    <input
                      id="drink-cup-msg"
                      type="text"
                      className="input"
                      placeholder="Ví dụ: Chúc buổi chiều code mượt không bug nhé — Từ Santa của bạn!"
                      value={cupMessage}
                      onChange={(e) => setCupMessage(e.target.value)}
                      maxLength={200}
                    />
                  </div>

                  {/* Khối Nâng cấp Ly Nước VIP bằng Xu */}
                  <div
                    style={{
                      padding: '13px 15px',
                      borderRadius: '12px',
                      background:
                        existingDrink?.isVip || upgradeVip
                          ? 'linear-gradient(135deg, #fffdf0 0%, #fdf2d4 100%)'
                          : '#faf7f2',
                      border:
                        existingDrink?.isVip || upgradeVip
                          ? '1.5px solid rgba(217, 155, 0, 0.55)'
                          : '1px solid rgba(120, 80, 40, 0.2)',
                    }}
                  >
                    {existingDrink?.isVip ? (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          fontWeight: 800,
                          color: '#9A6500',
                        }}
                      >
                        <Sparkles size={16} />
                        <span>
                          Đã mở khóa Ly Nước VIP (Full Topping / Upsize) cho người nhận của bạn!
                        </span>
                      </div>
                    ) : (
                      <label className="checkbox-inline" style={{ alignItems: 'flex-start' }}>
                        <input
                          id="drink-vip-upgrade-checkbox"
                          type="checkbox"
                          checked={upgradeVip}
                          onChange={(e) => setUpgradeVip(e.target.checked)}
                          style={{ marginTop: '3px' }}
                        />
                        <span>
                          <strong>
                            Nâng cấp lên Ly Nước VIP — Upsize / Full Topping (-
                            {events.drinkOrder.vipUpgradeCost} Xu)
                          </strong>
                          <span
                            className="field-hint"
                            style={{ display: 'block', marginTop: '2px' }}
                          >
                            Đánh dấu hạng VIP trên đơn đặt hàng của BTC và báo tin vui ẩn danh cho người nhận (Số dư hiện có: {wallet.coinsBalance} Xu, lần đầu đặt nước được cộng +100 Xu trước khi trừ!).
                          </span>
                        </span>
                      </label>
                    )}
                  </div>

                  <button
                    type="submit"
                    id="submit-drink-order-btn"
                    className="btn btn-primary"
                    disabled={busy || !drinkName}
                  >
                    <Gift size={16} />
                    <span>
                      {existingDrink
                        ? upgradeVip && !existingDrink.isVip
                          ? `Cập nhật & Nâng cấp Ly VIP (-${events.drinkOrder.vipUpgradeCost} Xu)`
                          : 'Cập nhật đơn nước đã đặt'
                        : upgradeVip
                          ? `Chốt Đặt Nước & Nâng Cấp VIP (-${events.drinkOrder.vipUpgradeCost} Xu)`
                          : 'Chốt Đặt Nước (+100 Điểm & +100 Xu)'}
                    </span>
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      )}

      {/* --- THIỆP THÔNG ĐIỆP 2 CHIỀU & HỘP THƯ MẬT --- */}
      {activeSubTab === 'whisper' && (
        <div className="form-stack" style={{ gap: '18px' }}>
          <div className="form-row-2">
            <div className="guest-selector-card" style={{ marginBottom: 0 }}>
              <h3 style={{ fontSize: '1.18rem', fontWeight: 800, marginBottom: '6px' }}>
                Gửi Thiệp Cho Người Nhận (+80 Điểm &amp; +80 Xu)
              </h3>
              {!assignment ? (
                <p className="field-hint">
                  Cần có Người nhận Secret Santa trước khi gửi thiệp mật thư.
                </p>
              ) : !events.whispers.open ? (
                <div className="alert alert-warn">
                  <Lock size={16} />
                  <span>Cổng gửi Thiệp Thông Điệp hiện đang khép lại.</span>
                </div>
              ) : (
                <form onSubmit={handleSendWhisper} className="form-stack">
                  <div className="field">
                    <span className="field-label">Chọn mẫu thiệp</span>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {(Object.keys(CARD_THEME_STYLES) as WhisperCardTheme[]).map((th) => (
                        <button
                          key={th}
                          type="button"
                          className={`tag-toggle ${cardTheme === th ? 'selected' : ''}`}
                          onClick={() => setCardTheme(th)}
                        >
                          {CARD_THEME_STYLES[th].label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="whisper-alias">
                      Bút danh ký tên ẩn danh
                    </label>
                    <input
                      id="whisper-alias"
                      type="text"
                      className="input"
                      value={whisperAlias}
                      onChange={(e) => setWhisperAlias(e.target.value)}
                      maxLength={50}
                    />
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="whisper-message">
                      Nội dung thiệp gửi tới {assignment.recipient.name} *
                    </label>
                    <textarea
                      id="whisper-message"
                      className="textarea"
                      placeholder="Viết lời chúc ấm áp hoặc để lại 1 câu đố nhỏ về bạn..."
                      value={whisperText}
                      onChange={(e) => setWhisperText(e.target.value)}
                      maxLength={400}
                    />
                  </div>

                  <div className="field">
                    <span className="field-label">Chế độ gửi thiệp</span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      <button
                        type="button"
                        id="whisper-mode-private-btn"
                        className={`tag-toggle ${!shareToWall ? 'selected' : ''}`}
                        onClick={() => setShareToWall(false)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                      >
                        <Lock size={13} />
                        <span>Chỉ gửi riêng cho người nhận</span>
                      </button>

                      <button
                        type="button"
                        id="whisper-mode-public-btn"
                        className={`tag-toggle ${shareToWall ? 'selected' : ''}`}
                        onClick={() => setShareToWall(true)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                      >
                        <Globe size={13} />
                        <span>Gửi riêng &amp; Public cho cả phòng xem</span>
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    id="send-whisper-btn"
                    className="btn btn-primary"
                    disabled={busy || !whisperText.trim()}
                  >
                    <Send size={15} />
                    <span>Gửi Thiệp Bí Mật</span>
                  </button>
                </form>
              )}

              {events.whispers.sent.length > 0 && (
                <div style={{ marginTop: '16px' }}>
                  <strong style={{ fontSize: '0.9rem' }}>
                    Thiệp bạn đã gửi cho người nhận ({events.whispers.sent.length}):
                  </strong>
                  <div style={{ display: 'grid', gap: '8px', marginTop: '8px' }}>
                    {events.whispers.sent.map((w) => (
                      <div
                        key={w.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '10px',
                          background: CARD_THEME_STYLES[w.cardTheme]?.bg || '#fff',
                          border: `1px solid ${CARD_THEME_STYLES[w.cardTheme]?.border || '#ddd'}`,
                          fontSize: '0.88rem',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            marginBottom: '4px',
                          }}
                        >
                          <span
                            className={
                              w.isPublic ? 'badge badge-warn' : 'badge badge-neutral'
                            }
                          >
                            {w.isPublic ? 'Public trên Tường' : 'Gửi riêng 1-1'}
                          </span>
                        </div>
                        <div>{w.message}</div>
                        {w.replyMessage && (
                          <div
                            style={{
                              marginTop: '6px',
                              paddingTop: '6px',
                              borderTop: '1px dashed rgba(0,0,0,0.12)',
                              color: 'var(--forest)',
                              fontWeight: 600,
                            }}
                          >
                            Người nhận hồi âm: &ldquo;{w.replyMessage}&rdquo;
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="guest-selector-card" style={{ marginBottom: 0 }}>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  marginBottom: '8px',
                }}
              >
                <h3 style={{ fontSize: '1.18rem', fontWeight: 800 }}>
                  Hộp Thư Với Santa Của Tôi
                </h3>
                {events.whispers.hasIncomingSanta && (
                  <button
                    type="button"
                    id="open-message-to-santa-card-btn"
                    className="btn btn-primary btn-sm"
                    onClick={() => setSantaLetterModalOpen(true)}
                  >
                    <Coins size={14} />
                    <span>
                      Chủ động nhắn cho Santa (-{events.whispers.messageToSantaCost} Xu)
                    </span>
                  </button>
                )}
              </div>

              {events.whispers.inbox.length === 0 ? (
                <p className="field-hint">
                  Chưa có thiệp nào từ Ông Già Noel của bạn. Bạn cũng có thể bấm nút{' '}
                  <strong>Chủ động nhắn cho Santa</strong> ở trên để gửi thư trước!
                </p>
              ) : (
                <div style={{ display: 'grid', gap: '12px' }}>
                  {events.whispers.inbox.map((w) => (
                    <div
                      key={w.id}
                      style={{
                        padding: '14px',
                        borderRadius: '12px',
                        background: CARD_THEME_STYLES[w.cardTheme]?.bg || '#fff',
                        border: `1.5px solid ${CARD_THEME_STYLES[w.cardTheme]?.border || '#ddd'}`,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontWeight: 700,
                          color: 'var(--burgundy)',
                          marginBottom: '6px',
                        }}
                      >
                        <MessageCircleHeart size={16} />
                        <span>Từ: {w.alias}</span>
                      </div>
                      <p style={{ fontSize: '0.93rem', marginBottom: '10px' }}>
                        {w.message}
                      </p>

                      {w.replyMessage ? (
                        <div
                          style={{
                            fontSize: '0.85rem',
                            color: 'var(--forest)',
                            fontWeight: 600,
                          }}
                        >
                          Bạn đã hồi âm: &ldquo;{w.replyMessage}&rdquo;
                        </div>
                      ) : (
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <input
                            type="text"
                            className="input"
                            placeholder="Nhắn hồi âm ẩn danh (+40 Điểm/Xu lần đầu)..."
                            value={replyDrafts[w.id] || ''}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({
                                ...prev,
                                [w.id]: e.target.value,
                              }))
                            }
                            maxLength={300}
                          />
                          <button
                            type="button"
                            className="btn btn-forest btn-sm"
                            disabled={busy || !(replyDrafts[w.id] || '').trim()}
                            onClick={() => handleReplyWhisper(w.id)}
                          >
                            Hồi âm
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Thư mà Người nhận của bạn chủ động tiêu Xu gửi tới bạn (Vai Santa) */}
          {events.whispers.lettersFromMyRecipient.length > 0 && (
            <div className="guest-selector-card" style={{ marginBottom: 0 }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 800, marginBottom: '6px' }}>
                Thư Từ Người Nhận Quà Gửi Tới Bạn (Vai Ông Già Noel — {events.whispers.lettersFromMyRecipient.length})
              </h3>
              <p className="field-hint" style={{ marginBottom: '12px' }}>
                Người nhận quà của bạn đã dùng Xu gửi thư nhắn trực tiếp cho bạn! Hãy trả lời ẩn danh để giữ kín danh tính nhé.
              </p>

              <div style={{ display: 'grid', gap: '12px' }}>
                {events.whispers.lettersFromMyRecipient.map((ltr) => (
                  <div
                    key={ltr.id}
                    style={{
                      padding: '14px',
                      borderRadius: '12px',
                      background: CARD_THEME_STYLES[ltr.cardTheme]?.bg || '#fff',
                      border: `1.5px solid ${CARD_THEME_STYLES[ltr.cardTheme]?.border || '#ddd'}`,
                    }}
                  >
                    <div style={{ fontWeight: 800, marginBottom: '6px', color: 'var(--forest)' }}>
                      Từ người nhận của bạn ({ltr.senderName || ltr.alias}):
                    </div>
                    <p style={{ fontSize: '0.93rem', marginBottom: '10px' }}>
                      {ltr.message}
                    </p>

                    {ltr.replyMessage ? (
                      <div
                        style={{
                          fontSize: '0.86rem',
                          color: 'var(--burgundy)',
                          fontWeight: 700,
                        }}
                      >
                        Bạn đã phản hồi ẩn danh: &ldquo;{ltr.replyMessage}&rdquo;
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <input
                          type="text"
                          className="input"
                          placeholder="Trả lời ẩn danh với tư cách Ông Già Noel..."
                          value={santaReplyDrafts[ltr.id] || ''}
                          onChange={(e) =>
                            setSantaReplyDrafts((prev) => ({
                              ...prev,
                              [ltr.id]: e.target.value,
                            }))
                          }
                          maxLength={300}
                        />
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={busy || !(santaReplyDrafts[ltr.id] || '').trim()}
                          onClick={() => handleReplyRecipientLetter(ltr.id)}
                        >
                          Phản hồi ẩn danh
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {(activeSubTab === 'fortune' || activeSubTab === 'detective') && (
        <DetectiveAndFortunePanel
          mode={activeSubTab}
          events={events}
          wallet={wallet}
          busy={busy}
          setBusy={setBusy}
          onFeedback={setFeedback}
          onMeUpdated={onMeUpdated}
        />
      )}

      <MessageToSantaModal
        open={santaLetterModalOpen}
        hasIncomingSanta={events.whispers.hasIncomingSanta}
        costCoins={events.whispers.messageToSantaCost}
        coinsBalance={wallet.coinsBalance}
        lettersToMySanta={events.whispers.lettersToMySanta}
        onClose={() => setSantaLetterModalOpen(false)}
        onSent={onMeUpdated}
        onHintsUpdated={onHintsUpdated}
      />
    </div>
  );
}
