import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Gift,
  Lock,
  MessageCircleHeart,
  Search,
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
import { matchesSearchQuery } from '../utils/text';

/**
 * Thuộc tính Trung Tâm Chuỗi Sự Kiện (Đặt Nước, Thiệp Thông Điệp, Quẻ Bói & Đoán Santa).
 */
export interface EventsHubProps {
  events: MyEventsBundle;
  wallet: WalletSummary;
  assignment: SecretAssignment | null;
  onGoToCabinetTab?: () => void;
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

/**
 * Trung tâm 4 sự kiện tương tác sau khi ghép cặp: Đặt Nước Hợp Gu, Thiệp Thông Điệp & Hộp Thư Mật,
 * Quẻ Bói Độ Hợp Cạ và Phòng Thám Tử Đoán Santa.
 */
export function EventsHub({
  events,
  wallet,
  assignment,
  onGoToCabinetTab,
  onMeUpdated,
  onHintsUpdated,
}: EventsHubProps) {
  const [subTab, setSubTab] = useState<'drink' | 'whisper' | 'fortune' | 'detective'>(
    'drink'
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Drink Order form state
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

  // Secret Whisper state
  const [cardTheme, setCardTheme] = useState<WhisperCardTheme>('warm_pine');
  const [whisperAlias, setWhisperAlias] = useState('Ông Già Noel Bí Mật');
  const [whisperText, setWhisperText] = useState('');
  const [shareToWall, setShareToWall] = useState(true);
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});

  // Detective state
  const [suspectSearch, setSuspectSearch] = useState('');
  const [suspect1Id, setSuspect1Id] = useState<string>(
    events.detective.suspect1Id ? String(events.detective.suspect1Id) : ''
  );
  const [suspect2Id, setSuspect2Id] = useState<string>(
    events.detective.suspect2Id ? String(events.detective.suspect2Id) : ''
  );

  const knownSantaTags = useMemo(() => {
    const shared = events.detective.fortune?.sharedTags || [];
    return Array.from(new Set([...shared, ...events.detective.unlockedExtraTags]));
  }, [events.detective.fortune, events.detective.unlockedExtraTags]);

  const filteredSuspects = useMemo(() => {
    return events.detective.suspectDirectory
      .filter((s) =>
        matchesSearchQuery(suspectSearch, s.name, s.nickname, ...s.hobbiesTags)
      )
      .map((s) => {
        const matchedCount = s.hobbiesTags.filter((t) =>
          knownSantaTags.includes(t)
        ).length;
        return { ...s, matchedCount };
      })
      .sort((a, b) => b.matchedCount - a.matchedCount);
  }, [events.detective.suspectDirectory, suspectSearch, knownSantaTags]);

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

  const handleDrawFortune = async () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.drawFortune();
      await onMeUpdated(res);
      setFeedback({
        type: 'success',
        text: 'Đã rút Quẻ Bói Duyên Phận với Ông Già Noel của bạn (+50 Điểm & +50 Xu)!',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể rút quẻ lúc này.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleBuyTagHint = async () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.buyDetectiveTagHint();
      await onMeUpdated(res);
      setFeedback({
        type: 'success',
        text: `Đã mở thêm 1 Tag sở thích ẩn của Santa (-${events.detective.tagHintCost} Xu)!`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể mua thêm Hint.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleBuyDislikesHint = async () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.buyDetectiveDislikesHint();
      await onMeUpdated(res);
      setFeedback({
        type: 'success',
        text: `Đã mở gợi ý "Điều Santa không thích" (-${events.detective.dislikesHintCost} Xu)!`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể mua Hint này.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitGuess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspect1Id || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.submitSantaGuess({
        suspect1Id: Number(suspect1Id),
        suspect2Id: suspect2Id ? Number(suspect2Id) : null,
      });
      await onMeUpdated(res);
      setFeedback({
        type: 'success',
        text: 'Đã niêm phong hồ sơ dự đoán Santa! Điểm thưởng (+250 / +120 Điểm) sẽ tự động cộng khi BTC bấm Chấm điểm.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể lưu dự đoán.',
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
        <button
          type="button"
          className={`btn ${subTab === 'drink' ? 'btn-primary' : 'btn-outline'} btn-sm`}
          onClick={() => {
            setSubTab('drink');
            setFeedback(null);
          }}
        >
          <span>
            1. Đặt Nước ({events.drinkOrder.open ? 'Đang mở' : 'Đang đóng'})
          </span>
        </button>

        <button
          type="button"
          className={`btn ${subTab === 'whisper' ? 'btn-primary' : 'btn-outline'} btn-sm`}
          onClick={() => {
            setSubTab('whisper');
            setFeedback(null);
          }}
        >
          <span>
            2. Thiệp Thông Điệp &amp; Hộp Thư ({events.whispers.inbox.length})
          </span>
        </button>

        <button
          type="button"
          className={`btn ${subTab === 'fortune' ? 'btn-primary' : 'btn-outline'} btn-sm`}
          onClick={() => {
            setSubTab('fortune');
            setFeedback(null);
          }}
        >
          <span>
            3. Quẻ Bói Hợp Cạ ({events.detective.fortuneOpen ? 'Đang mở' : 'Đang đóng'})
          </span>
        </button>

        <button
          type="button"
          className={`btn ${subTab === 'detective' ? 'btn-primary' : 'btn-outline'} btn-sm`}
          onClick={() => {
            setSubTab('detective');
            setFeedback(null);
          }}
        >
          <span>
            4. Đoán Santa ({events.detective.guessOpen ? 'Đang mở' : events.detective.scored ? 'Đã chấm' : 'Đang đóng'})
          </span>
        </button>

        {onGoToCabinetTab && (
          <button
            type="button"
            className="btn btn-forest btn-sm"
            onClick={onGoToCabinetTab}
          >
            <span>
              5. Kê khai Tủ Quà Noel (+100 / +80 / +50 Điểm &amp; Xu)
            </span>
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

      {/* --- SUB-TAB 1: EVENT ĐẶT NƯỚC HỢP GU --- */}
      {subTab === 'drink' && (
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
                    Cổng đặt nước hiện đang đóng.{' '}
                    {existingDrink
                      ? `Đơn bạn đã lưu: ${existingDrink.drinkName} (${existingDrink.sugarLevel}, ${existingDrink.iceLevel}).`
                      : 'Hãy chờ BTC hô mở cổng đặt nước trên group chat nhé!'}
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

      {/* --- SUB-TAB 2: THIỆP THÔNG ĐIỆP & HỘP THƯ MẬT --- */}
      {subTab === 'whisper' && (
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
                <span>Cổng gửi Thiệp Thông Điệp hiện đang đóng. Chờ BTC mở đợt tiếp theo nhé!</span>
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

      {/* --- SUB-TAB 3: QUẺ BÓI ĐỘ HỢP CẠ --- */}
      {subTab === 'fortune' && (
        <div className="guest-selector-card" style={{ textAlign: 'center' }}>
          <h3 style={{ fontSize: '1.3rem', fontWeight: 800, marginBottom: '6px' }}>
            Quẻ Bói Độ Hợp Cạ Với Santa Của Bạn (+50 Điểm &amp; +50 Xu)
          </h3>
          <p className="field-hint" style={{ maxWidth: '540px', margin: '0 auto 18px' }}>
            Khám phá chỉ số đồng điệu và các Tag sở thích giao thoa giữa bạn và Ông Già Noel đang bí mật chuẩn bị quà cho bạn!
          </p>

          {!events.detective.fortuneDrawn ? (
            !events.detective.fortuneOpen ? (
              <div className="alert alert-warn" style={{ textAlign: 'left' }}>
                <Lock size={17} />
                <span>Event Quẻ Bói Độ Hợp Cạ hiện chưa mở. Hãy đón chờ hiệu lệnh từ BTC!</span>
              </div>
            ) : !events.detective.hasIncomingSanta ? (
              <div className="alert alert-warn" style={{ textAlign: 'left' }}>
                <Lock size={17} />
                <span>Vòng ghép cặp Santa đang hoàn tất — khi bạn đã có Santa nhận tặng, hãy bấm rút quẻ nhé!</span>
              </div>
            ) : (
              <button
                type="button"
                id="draw-fortune-btn"
                className="btn btn-primary btn-lg"
                disabled={busy}
                onClick={handleDrawFortune}
              >
                <Sparkles size={18} />
                <span>Gieo Quẻ Duyên Phận Ngay (+50 Điểm &amp; +50 Xu)</span>
              </button>
            )
          ) : (
            events.detective.fortune && (
              <div
                style={{
                  maxWidth: '520px',
                  margin: '0 auto',
                  padding: '22px',
                  borderRadius: '16px',
                  background: 'linear-gradient(135deg, #fffdf6 0%, #fcefdc 100%)',
                  border: '2px solid rgba(181, 18, 27, 0.28)',
                }}
              >
                <div className="section-kicker">Quẻ Duyên Phận Bắc Cực</div>
                <div
                  style={{
                    fontSize: '2.6rem',
                    fontWeight: 900,
                    color: 'var(--burgundy)',
                    margin: '6px 0',
                  }}
                >
                  {events.detective.fortune.compatibilityPct}% Hợp Cạ
                </div>
                <p style={{ fontWeight: 700, marginBottom: '12px' }}>
                  {events.detective.fortune.commentary}
                </p>

                <div style={{ textAlign: 'left', marginTop: '14px' }}>
                  <div className="field-label">
                    Sở thích TRÙNG NHAU giữa bạn và Santa (
                    {events.detective.fortune.sharedTags.length}/
                    {events.detective.fortune.santaTotalHobbiesCount} tag của Santa):
                  </div>
                  {events.detective.fortune.sharedTags.length > 0 ? (
                    <div className="mini-tag-list" style={{ marginTop: '6px' }}>
                      {events.detective.fortune.sharedTags.map((t) => (
                        <span key={t} className="mini-tag">
                          {t}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="field-hint">
                      Không trùng Tag sở thích nào — bạn có thể loại ngay những ai có trùng sở thích với bạn khi Đoán Santa!
                    </p>
                  )}
                </div>
              </div>
            )
          )}
        </div>
      )}

      {/* --- SUB-TAB 4: PHÒNG THÁM TỬ SOI NGƯỢC & ĐOÁN SANTA --- */}
      {subTab === 'detective' && (
        <div className="guest-selector-card">
          <h3 style={{ fontSize: '1.25rem', fontWeight: 800, marginBottom: '6px' }}>
            Phòng Thám Tử: Soi Ngược Sở Thích &amp; Đoán Santa (+250 / +120 Điểm)
          </h3>
          <p className="field-hint" style={{ marginBottom: '16px' }}>
            Dùng Xu mở thêm các Tag sở thích còn ẩn của Santa tặng bạn, đối chiếu với Sổ tay 38 đồng nghiệp và chốt tối đa 2 Nghi phạm. (Santa bị đoán trúng KHÔNG bị trừ điểm!).
          </p>

          {events.detective.scored && events.detective.scoredXp !== null && (
            <div className="alert alert-success" style={{ marginBottom: '16px' }}>
              <CheckCircle2 size={18} />
              <span>
                BTC đã công bố chấm điểm Đoán Santa: Bạn nhận được{' '}
                <strong>+{events.detective.scoredXp} Điểm Xếp Hạng</strong> từ hồ sơ dự đoán của mình!
              </span>
            </div>
          )}

          {!events.detective.guessOpen && !events.detective.scored ? (
            <div className="alert alert-warn">
              <Lock size={17} />
              <span>
                Phòng Thám Tử Đoán Santa hiện chưa mở. Hãy tích lũy thật nhiều Xu từ các nhiệm vụ trước để sẵn sàng mua Hint phá án nhé!
              </span>
            </div>
          ) : (
            <div className="form-stack" style={{ gap: '18px' }}>
              {/* Khu vực Manh mối đã thu thập & Mua thêm Hint bằng Xu */}
              <div
                style={{
                  padding: '16px',
                  borderRadius: '12px',
                  background: '#faf6ef',
                  border: '1.5px solid rgba(120, 80, 40, 0.2)',
                }}
              >
                <div style={{ fontWeight: 800, marginBottom: '8px' }}>
                  Hồ sơ manh mối về Santa của bạn (Số dư: {wallet.coinsBalance} Xu):
                </div>

                <div style={{ marginBottom: '10px' }}>
                  <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>
                    Các Tag sở thích của Santa đã lộ diện ({knownSantaTags.length}):
                  </span>
                  {knownSantaTags.length > 0 ? (
                    <div className="mini-tag-list" style={{ marginTop: '6px' }}>
                      {knownSantaTags.map((t) => (
                        <span key={t} className="mini-tag">
                          {t}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="field-hint">
                      Chưa có Tag nào lộ diện (hãy rút Quẻ Bói Hợp Cạ hoặc bấm mua Hint bên dưới).
                    </p>
                  )}
                </div>

                {events.detective.unlockedDislikes && (
                  <div className="dislike-box" style={{ marginBottom: '12px' }}>
                    <strong>Điều Santa của bạn không thích:</strong>{' '}
                    {events.detective.santaDislikesText}
                  </div>
                )}

                {events.detective.guessOpen && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                    <button
                      type="button"
                      id="buy-santa-tag-hint-btn"
                      className="btn btn-outline btn-sm"
                      disabled={
                        busy || events.detective.remainingHiddenTagsCount === 0
                      }
                      onClick={handleBuyTagHint}
                    >
                      <Eye size={14} />
                      <span>
                        {events.detective.remainingHiddenTagsCount > 0
                          ? `Mở 1 Tag sở thích ẩn của Santa (-${events.detective.tagHintCost} Xu · Còn ${events.detective.remainingHiddenTagsCount} tag ẩn)`
                          : 'Đã mở hết Tag sở thích của Santa'}
                      </span>
                    </button>

                    {!events.detective.unlockedDislikes && (
                      <button
                        type="button"
                        id="buy-santa-dislikes-hint-btn"
                        className="btn btn-outline btn-sm"
                        disabled={busy}
                        onClick={handleBuyDislikesHint}
                      >
                        <Eye size={14} />
                        <span>
                          Mở xem &ldquo;Điều Santa không thích&rdquo; (-
                          {events.detective.dislikesHintCost} Xu)
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Form chốt 2 Nghi phạm */}
              {events.detective.guessOpen && (
                <form onSubmit={handleSubmitGuess} className="form-stack">
                  <div className="form-row-2">
                    <div className="field">
                      <label className="field-label" htmlFor="suspect-1-select">
                        Nghi phạm #1 (Trúng nhận +250 Điểm) *
                      </label>
                      <select
                        id="suspect-1-select"
                        className="select"
                        value={suspect1Id}
                        onChange={(e) => setSuspect1Id(e.target.value)}
                        required
                      >
                        <option value="">-- Chọn Nghi phạm số 1 --</option>
                        {events.detective.suspectDirectory.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                            {s.nickname ? ` (${s.nickname})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="field">
                      <label className="field-label" htmlFor="suspect-2-select">
                        Nghi phạm #2 dự phòng (Trúng nhận +120 Điểm)
                      </label>
                      <select
                        id="suspect-2-select"
                        className="select"
                        value={suspect2Id}
                        onChange={(e) => setSuspect2Id(e.target.value)}
                      >
                        <option value="">-- Tùy chọn nghi phạm dự phòng --</option>
                        {events.detective.suspectDirectory
                          .filter((s) => String(s.id) !== suspect1Id)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                              {s.nickname ? ` (${s.nickname})` : ''}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <button
                      type="submit"
                      id="submit-santa-guess-btn"
                      className="btn btn-primary"
                      disabled={busy || !suspect1Id}
                    >
                      <CheckCircle2 size={16} />
                      <span>
                        {events.detective.suspect1Id
                          ? 'Cập nhật Hồ Sơ Nghi Phạm'
                          : 'Niêm Phong Đáp Án Đoán Santa'}
                      </span>
                    </button>
                  </div>
                </form>
              )}

              {/* Sổ tay đối chiếu sở thích 38 đồng nghiệp */}
              <div>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    marginBottom: '10px',
                  }}
                >
                  <strong>
                    Sổ Tay Đối Chiếu Sở Thích ({filteredSuspects.length} đồng nghiệp)
                  </strong>
                  <div className="search-box">
                    <Search size={15} className="search-box-icon" />
                    <input
                      type="text"
                      className="input"
                      placeholder="Lọc theo tên hoặc sở thích..."
                      value={suspectSearch}
                      onChange={(e) => setSuspectSearch(e.target.value)}
                    />
                  </div>
                </div>

                <div
                  style={{
                    maxHeight: '300px',
                    overflowY: 'auto',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
                    gap: '10px',
                  }}
                >
                  {filteredSuspects.map((s) => (
                    <div
                      key={s.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '10px',
                        border:
                          s.matchedCount > 0
                            ? '1.5px solid rgba(20, 107, 83, 0.35)'
                            : '1px solid rgba(120, 80, 50, 0.16)',
                        background: '#fff',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: '6px',
                          marginBottom: '4px',
                        }}
                      >
                        <strong>{s.name}</strong>
                        {knownSantaTags.length > 0 && (
                          <span className="badge badge-neutral">
                            Khớp {s.matchedCount}/{knownSantaTags.length}
                          </span>
                        )}
                      </div>
                      <div className="mini-tag-list">
                        {s.hobbiesTags.map((t) => (
                          <span
                            key={t}
                            className="mini-tag"
                            style={
                              knownSantaTags.includes(t)
                                ? {
                                    background: 'rgba(20, 107, 83, 0.15)',
                                    fontWeight: 700,
                                  }
                                : undefined
                            }
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                      {s.dislikes && (
                        <div className="field-hint" style={{ marginTop: '6px' }}>
                          Không thích: {s.dislikes}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
