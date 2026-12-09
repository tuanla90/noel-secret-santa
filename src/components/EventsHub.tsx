import { useMemo, useState } from 'react';
import { BookOpen, Gift, Lock, MessageCircleHeart, Send } from 'lucide-react';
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
 * Trung tâm các sự kiện tương tác đang mở: sự kiện nào BTC chưa mở sẽ không hiển thị để giữ bí mật.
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

  const [cardTheme, setCardTheme] = useState<WhisperCardTheme>('warm_pine');
  const [whisperAlias, setWhisperAlias] = useState('Ông Già Noel Bí Mật');
  const [whisperText, setWhisperText] = useState('');
  const [shareToWall, setShareToWall] = useState(true);
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});

  // Chỉ hiển thị các sự kiện đã mở (hoặc người chơi đã từng tham gia / đã có kết quả)
  const visibleTabs = useMemo(() => {
    const list: Array<{ key: SubTabKey; label: string }> = [];
    if (events.drinkOrder.open || Boolean(events.drinkOrder.myOrder)) {
      list.push({
        key: 'drink',
        label: 'Đặt Nước Hợp Gu',
      });
    }
    if (
      events.whispers.open ||
      events.whispers.inbox.length > 0 ||
      events.whispers.sent.length > 0
    ) {
      list.push({
        key: 'whisper',
        label: `Thiệp Thông Điệp & Hộp Thư (${events.whispers.inbox.length})`,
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
        label: events.detective.scored ? 'Đoán Santa (Đã chấm)' : 'Phòng Thám Tử Đoán Santa',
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
    try {
      const res = await api.submitDrinkOrder({
        drinkName,
        sugarLevel,
        iceLevel,
        toppingNote,
        cupMessage,
      });
      await onMeUpdated(res);
      setFeedback({
        type: 'success',
        text: 'Đã chốt đơn nước hợp gu cho Người nhận bí mật (+100 Điểm & +100 Xu cho lần đầu)!',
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

      {/* --- EVENT ĐẶT NƯỚC HỢP GU --- */}
      {activeSubTab === 'drink' && (
        <div className="guest-selector-card">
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
                      ? `Đơn bạn đã lưu: ${existingDrink.drinkName} (${existingDrink.sugarLevel}, ${existingDrink.iceLevel}).`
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

                  <button
                    type="submit"
                    id="submit-drink-order-btn"
                    className="btn btn-primary"
                    disabled={busy || !drinkName}
                  >
                    <Gift size={16} />
                    <span>
                      {existingDrink
                        ? 'Cập nhật đơn nước đã đặt'
                        : 'Chốt Đặt Nước (+100 Điểm & +100 Xu)'}
                    </span>
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      )}

      {/* --- THIỆP THÔNG ĐIỆP & HỘP THƯ MẬT --- */}
      {activeSubTab === 'whisper' && (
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
                <span>Cổng gửi Thiệp Thông Điệp hiện đã khép lại.</span>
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

                <label className="checkbox-inline">
                  <input
                    type="checkbox"
                    checked={shareToWall}
                    onChange={(e) => setShareToWall(e.target.checked)}
                  />
                  <span>Đăng đồng thời lời nhắn này lên Tường Bí Mật Chung ở cuối trang</span>
                </label>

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
                  Thiệp bạn đã gửi ({events.whispers.sent.length}):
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
            <h3 style={{ fontSize: '1.18rem', fontWeight: 800, marginBottom: '6px' }}>
              Hộp Thư Santa Gửi Cho Tôi (+40 Điểm &amp; +40 Xu khi hồi âm)
            </h3>
            {events.whispers.inbox.length === 0 ? (
              <p className="field-hint">
                Chưa có mật thư nào từ Ông Già Noel của bạn. Khi Santa gửi thiệp, thư sẽ xuất hiện tại đây!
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
                          placeholder="Nhắn hồi âm ẩn danh cho Santa..."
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
    </div>
  );
}
