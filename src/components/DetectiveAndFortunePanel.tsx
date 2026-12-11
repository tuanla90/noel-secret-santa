import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Lock,
  Radar,
  Search,
  Sparkles,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type { MePayload, MyEventsBundle, WalletSummary } from '../types';
import { matchesSearchQuery } from '../utils/text';

/**
 * Thuộc tính cho bảng Quẻ Bói Hợp Cạ & Phòng Thám Tử Đoán Santa.
 */
export interface DetectiveAndFortunePanelProps {
  mode: 'fortune' | 'detective';
  events: MyEventsBundle;
  wallet: WalletSummary;
  busy: boolean;
  setBusy: (v: boolean) => void;
  onFeedback: (fb: { type: 'success' | 'error'; text: string } | null) => void;
  onMeUpdated: (payload: MePayload) => Promise<void>;
}

/**
 * Giao diện Event Quẻ Bói Độ Hợp Cạ và Phòng Thám Tử Soi Ngược Sở Thích, Radar Loại Trừ Nhiễu & Đoán Santa.
 */
export function DetectiveAndFortunePanel({
  mode,
  events,
  wallet,
  busy,
  setBusy,
  onFeedback,
  onMeUpdated,
}: DetectiveAndFortunePanelProps) {
  const [suspectSearch, setSuspectSearch] = useState('');
  const [suspect1Id, setSuspect1Id] = useState<string>(
    events.detective.suspect1Id ? String(events.detective.suspect1Id) : ''
  );
  const [suspect2Id, setSuspect2Id] = useState<string>(
    events.detective.suspect2Id ? String(events.detective.suspect2Id) : ''
  );

  const eliminatedSet = useMemo(
    () => new Set(events.detective.eliminatedIds || []),
    [events.detective.eliminatedIds]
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
        const eliminated = eliminatedSet.has(s.id);
        return { ...s, matchedCount, eliminated };
      })
      .sort((a, b) => {
        if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
        return b.matchedCount - a.matchedCount;
      });
  }, [events.detective.suspectDirectory, suspectSearch, knownSantaTags, eliminatedSet]);

  const handleDrawFortune = async () => {
    if (busy) return;
    setBusy(true);
    onFeedback(null);
    try {
      const res = await api.drawFortune();
      await onMeUpdated(res);
      onFeedback({
        type: 'success',
        text: 'Đã rút Quẻ Bói Duyên Phận với Ông Già Noel của bạn (+50 Điểm & +50 Xu)!',
      });
    } catch (err) {
      onFeedback({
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
    onFeedback(null);
    try {
      const res = await api.buyDetectiveTagHint();
      await onMeUpdated(res);
      onFeedback({
        type: 'success',
        text: `Đã mở thêm 1 Tag sở thích ẩn của Santa (-${events.detective.tagHintCost} Xu)!`,
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể mua Hint Tag.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleBuyDislikesHint = async () => {
    if (busy) return;
    setBusy(true);
    onFeedback(null);
    try {
      const res = await api.buyDetectiveDislikesHint();
      await onMeUpdated(res);
      onFeedback({
        type: 'success',
        text: `Đã mở mục "Điều Santa không thích" (-${events.detective.dislikesHintCost} Xu)!`,
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể mua Hint này.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleActivateRadar = async () => {
    if (busy) return;
    setBusy(true);
    onFeedback(null);
    try {
      const res = await api.activateDetectiveRadar();
      await onMeUpdated(res);
      onFeedback({
        type: 'success',
        text: `Radar đã quét và gạch tên thêm ${res.radarEliminatedCount} đồng nghiệp chắc chắn KHÔNG PHẢI Santa của bạn (-${events.detective.radarCost} Xu)!`,
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể kích hoạt Radar.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitGuess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspect1Id || busy) return;
    setBusy(true);
    onFeedback(null);
    try {
      const res = await api.submitSantaGuess({
        suspect1Id: Number(suspect1Id),
        suspect2Id: suspect2Id ? Number(suspect2Id) : null,
      });
      await onMeUpdated(res);
      onFeedback({
        type: 'success',
        text: 'Đã niêm phong Hồ sơ Nghi phạm Santa! Bạn vẫn có thể đổi đáp án cho tới khi BTC khóa sổ chấm điểm.',
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể lưu dự đoán.',
      });
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'fortune') {
    return (
      <div className="guest-selector-card" style={{ textAlign: 'center' }}>
        <h3 style={{ fontSize: '1.3rem', fontWeight: 800, marginBottom: '6px' }}>
          Quẻ Bói Độ Hợp Cạ Với Santa Của Bạn (+50 Điểm &amp; +50 Xu)
        </h3>
        <p className="field-hint" style={{ maxWidth: '540px', margin: '0 auto 18px' }}>
          Khám phá chỉ số đồng điệu và các Tag sở thích giao thoa giữa bạn và Ông Già Noel đang bí mật chuẩn bị quà cho bạn!
        </p>

        {!events.detective.fortuneDrawn ? (
          !events.detective.hasIncomingSanta ? (
            <div className="alert alert-warn" style={{ textAlign: 'left' }}>
              <Lock size={17} />
              <span>
                Vòng ghép cặp Santa đang hoàn tất — khi bạn đã có Santa nhận tặng, hãy bấm rút quẻ nhé!
              </span>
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
                    Không trùng Tag sở thích nào — bạn có thể loại ngay những ai có trùng sở thích với bạn!
                  </p>
                )}
              </div>
            </div>
          )
        )}
      </div>
    );
  }

  const radarRemaining = Math.max(
    0,
    events.detective.radarMaxUses - events.detective.radarUses
  );

  return (
    <div className="guest-selector-card">
      <h3 style={{ fontSize: '1.25rem', fontWeight: 800, marginBottom: '6px' }}>
        Phòng Thám Tử: Soi Ngược Sở Thích, Radar Loại Trừ &amp; Đoán Santa (+250 / +120 Điểm)
      </h3>
      <p className="field-hint" style={{ marginBottom: '16px' }}>
        Dùng Xu mở thêm Tag sở thích ẩn, kích hoạt Radar gạch tên người không phải Santa và chốt tối đa 2 Nghi phạm. (Santa bị đoán trúng KHÔNG bị trừ điểm!).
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

      <div className="form-stack" style={{ gap: '18px' }}>
        <div
          style={{
            padding: '16px',
            borderRadius: '12px',
            background: '#faf6ef',
            border: '1.5px solid rgba(120, 80, 40, 0.2)',
          }}
        >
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
            <div style={{ fontWeight: 800 }}>
              Hồ sơ manh mối về Santa của bạn (Số dư: {wallet.coinsBalance} Xu):
            </div>

            {eliminatedSet.size > 0 && (
              <span className="badge badge-success">
                <Radar size={12} />
                <span>Radar đã gạch tên {eliminatedSet.size} người nhiễu</span>
              </span>
            )}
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
                Chưa có Tag nào lộ diện (hãy bấm mua Hint hoặc quét Radar bên dưới).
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
                disabled={busy || events.detective.remainingHiddenTagsCount === 0}
                onClick={handleBuyTagHint}
              >
                <Eye size={14} />
                <span>
                  {events.detective.remainingHiddenTagsCount > 0
                    ? `Mở 1 Tag sở thích ẩn (-${events.detective.tagHintCost} Xu · Còn ${events.detective.remainingHiddenTagsCount})`
                    : 'Đã mở hết Tag của Santa'}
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
                    Mở &ldquo;Điều không thích&rdquo; (-
                    {events.detective.dislikesHintCost} Xu)
                  </span>
                </button>
              )}

              <button
                type="button"
                id="activate-detective-radar-btn"
                className="btn btn-forest btn-sm"
                disabled={busy || radarRemaining === 0}
                onClick={handleActivateRadar}
              >
                <Radar size={14} />
                <span>
                  {radarRemaining > 0
                    ? `Radar Loại Trừ ${events.detective.radarBatchSize} Người Nhiễu (-${events.detective.radarCost} Xu · Còn ${radarRemaining}/${events.detective.radarMaxUses} lượt)`
                    : `Đã quét tối đa Radar (${events.detective.radarMaxUses}/${events.detective.radarMaxUses})`}
                </span>
              </button>
            </div>
          )}
        </div>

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
                  {events.detective.suspectDirectory.map((s) => {
                    const isElim = eliminatedSet.has(s.id);
                    return (
                      <option key={s.id} value={s.id} disabled={isElim}>
                        {s.name}
                        {s.nickname ? ` (${s.nickname})` : ''}
                        {isElim ? ' [Radar đã loại trừ]' : ''}
                      </option>
                    );
                  })}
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
                    .map((s) => {
                      const isElim = eliminatedSet.has(s.id);
                      return (
                        <option key={s.id} value={s.id} disabled={isElim}>
                          {s.name}
                          {s.nickname ? ` (${s.nickname})` : ''}
                          {isElim ? ' [Radar đã loại trừ]' : ''}
                        </option>
                      );
                    })}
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
              Sổ Tay Đối Chiếu Sở Thích (
              {filteredSuspects.filter((s) => !s.eliminated).length} nghi phạm còn lại /{' '}
              {filteredSuspects.length} tổng)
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
                  opacity: s.eliminated ? 0.48 : 1,
                  border: s.eliminated
                    ? '1.5px dashed rgba(120, 80, 50, 0.28)'
                    : s.matchedCount > 0
                      ? '1.5px solid rgba(20, 107, 83, 0.35)'
                      : '1px solid rgba(120, 80, 50, 0.16)',
                  background: s.eliminated ? '#f5f2ed' : '#fff',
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
                  <strong
                    style={{
                      textDecoration: s.eliminated ? 'line-through' : 'none',
                    }}
                  >
                    {s.name}
                  </strong>
                  {s.eliminated ? (
                    <span className="badge badge-neutral">Radar đã loại</span>
                  ) : knownSantaTags.length > 0 ? (
                    <span className="badge badge-neutral">
                      Khớp {s.matchedCount}/{knownSantaTags.length}
                    </span>
                  ) : null}
                </div>
                <div className="mini-tag-list">
                  {s.hobbiesTags.map((t) => (
                    <span
                      key={t}
                      className="mini-tag"
                      style={
                        !s.eliminated && knownSantaTags.includes(t)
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
    </div>
  );
}
