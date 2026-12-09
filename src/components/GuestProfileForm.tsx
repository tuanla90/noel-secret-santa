import { useState } from 'react';
import { ArrowRight, CheckCircle2, Plus, Save, Trash2 } from 'lucide-react';
import { api, ApiError } from '../api';
import type { GuestProfile, MePayload, RsvpStatus, WishlistItem } from '../types';

interface GuestProfileFormProps {
  guest: GuestProfile;
  hobbyOptions: string[];
  hasPicked: boolean;
  profileCompletedRank?: number | null;
  onUpdated: (payload: MePayload) => void;
  onSharedHobbyAdded: (options: string[]) => void;
  onGoToPickTab: () => void;
}

const RSVP_OPTIONS: { value: RsvpStatus; label: string }[] = [
  { value: 'attending', label: 'Chắc chắn tham gia tiệc' },
  { value: 'remote_gift', label: 'Gửi quà từ xa (không dự trực tiếp)' },
  { value: 'unsure', label: 'Đang thu xếp lịch' },
  { value: 'pending', label: 'Chưa xác nhận' },
];

export function GuestProfileForm({
  guest,
  hobbyOptions,
  hasPicked,
  profileCompletedRank,
  onUpdated,
  onSharedHobbyAdded,
  onGoToPickTab,
}: GuestProfileFormProps) {
  const [nickname, setNickname] = useState(guest.nickname);
  const [rsvpStatus, setRsvpStatus] = useState<RsvpStatus>(guest.rsvpStatus);
  const [hobbiesTags, setHobbiesTags] = useState<string[]>(guest.hobbiesTags);
  const [customTag, setCustomTag] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const [hobbiesNote, setHobbiesNote] = useState(guest.hobbiesNote);
  const [wishlist, setWishlist] = useState<WishlistItem[]>(guest.wishlist);
  const [dislikes, setDislikes] = useState(guest.dislikes);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const toggleTag = (tag: string) => {
    setSuccessMsg('');
    setHobbiesTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const addCustomTag = async () => {
    const clean = customTag.trim().replace(/\s+/g, ' ');
    if (!clean || addingTag) return;
    setError('');
    setAddingTag(true);
    try {
      const res = await api.addSharedHobbyOption(clean);
      onSharedHobbyAdded(res.hobbyOptions);
      if (!hobbiesTags.includes(res.added)) {
        setHobbiesTags((prev) => [...prev, res.added].slice(0, 20));
      }
      setCustomTag('');
      setSuccessMsg(
        `Đã thêm "${res.added}" vào danh sách sở thích chung cho cả nhóm!`
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Không thể thêm sở thích lúc này.'
      );
    } finally {
      setAddingTag(false);
    }
  };

  const addWishlistRow = () => {
    setSuccessMsg('');
    if (wishlist.length >= 15) return;
    setWishlist((prev) => [...prev, { title: '', url: '', note: '' }]);
  };

  const updateWishlistRow = (
    idx: number,
    field: keyof WishlistItem,
    value: string
  ) => {
    setSuccessMsg('');
    setWishlist((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
  };

  const removeWishlistRow = (idx: number) => {
    setSuccessMsg('');
    setWishlist((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (hobbiesTags.length < 3) {
      setError('Vui lòng chọn tối thiểu 3 thẻ sở thích (bắt buộc).');
      return;
    }
    if (!hobbiesNote.trim()) {
      setError(
        'Mục "Chia sẻ thêm về gu cá nhân, size hoặc màu yêu thích" là bắt buộc.'
      );
      return;
    }
    if (!dislikes.trim()) {
      setError(
        'Mục "Điều không thích hoặc dị ứng" là bắt buộc (nếu dễ tính có thể ghi "Không kiêng gì").'
      );
      return;
    }

    setSaving(true);
    try {
      const cleanedWishlist = wishlist
        .map((w) => ({
          title: w.title.trim(),
          url: w.url.trim(),
          note: w.note.trim(),
        }))
        .filter((w) => w.title || w.url || w.note);

      const res = await api.updateMyProfile({
        nickname: nickname.trim(),
        rsvpStatus,
        hobbiesTags,
        hobbiesNote: hobbiesNote.trim(),
        wishlist: cleanedWishlist,
        dislikes: dislikes.trim(),
      });
      onUpdated(res);
      setSuccessMsg(
        'Đã lưu hồ sơ & Wishlist! Các sở thích mới cũng được lưu chung để mọi người cùng chọn.'
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Không thể lưu hồ sơ lúc này. Vui lòng thử lại.'
      );
    } finally {
      setSaving(false);
    }
  };

  const allAvailableTags = Array.from(
    new Set([...hobbyOptions, ...hobbiesTags])
  );

  return (
    <form className="form-stack" onSubmit={handleSubmit} id="guest-profile-form">
      <div
        className="alert alert-warn"
        style={{ background: '#fdf8ec', borderColor: 'rgba(217, 155, 0, 0.4)' }}
      >
        <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
        <div>
          {profileCompletedRank ? (
            <span>
              <strong>Đã hoàn thành Nhiệm vụ Hồ sơ chuẩn ở vị trí #{profileCompletedRank}!</strong> Bạn vẫn có thể cập nhật thêm Wishlist hoặc chỉnh sửa sở thích bất cứ lúc nào.
            </span>
          ) : (
            <span>
              <strong>Event 1 — Khai Hồ Sơ Đua Top:</strong> Chọn tối thiểu{' '}
              <strong>3 sở thích</strong> + điền mục <strong>Chia sẻ thêm</strong> &amp;{' '}
              <strong>Không thích</strong> để nhận thưởng hoàn thành sớm:{' '}
              <strong>Top 1–5 (+200 Điểm/Xu)</strong> · Top 6–15 (+160) · Top 16–28 (+130) · Top 29–39 (+100)!
            </span>
          )}
        </div>
      </div>

      <div className="form-row-2">
        <div className="field">
          <label className="field-label" htmlFor="profile-nickname">
            Biệt danh / Tên gọi thân mật
          </label>
          <input
            id="profile-nickname"
            type="text"
            className="input"
            placeholder="Ví dụ: Mía, Nam Cà Phê..."
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={60}
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="profile-rsvp">
            Trạng thái tham dự tiệc
          </label>
          <select
            id="profile-rsvp"
            className="select"
            value={rsvpStatus}
            onChange={(e) => setRsvpStatus(e.target.value as RsvpStatus)}
          >
            {RSVP_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="field">
        <span className="field-label">
          Sở thích &amp; gu của bạn * (Tối thiểu 3 thẻ — Đã chọn {hobbiesTags.length}/3)
        </span>
        <span className="field-hint">
          Chọn từ gợi ý có sẵn hoặc tự thêm sở thích mới — hệ thống sẽ lưu chung để bạn khác cũng có thể chọn lại.
        </span>
        <div className="tag-cloud" role="group" aria-label="Chọn sở thích">
          {allAvailableTags.map((tag) => {
            const active = hobbiesTags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                className={`tag-toggle ${active ? 'selected' : ''}`}
                onClick={() => toggleTag(tag)}
                aria-pressed={active}
              >
                {tag}
              </button>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: '8px', marginTop: '6px', flexWrap: 'wrap' }}>
          <input
            id="profile-custom-tag"
            type="text"
            className="input"
            style={{ flex: 1, minWidth: '210px' }}
            placeholder="Nhập sở thích mới (vd: Gốm thủ công, Matcha...)"
            value={customTag}
            onChange={(e) => setCustomTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addCustomTag();
              }
            }}
            maxLength={40}
          />
          <button
            type="button"
            id="add-shared-hobby-btn"
            className="btn btn-outline"
            onClick={addCustomTag}
            disabled={addingTag || !customTag.trim()}
          >
            <Plus size={16} />
            <span>{addingTag ? 'Đang lưu...' : 'Thêm & Lưu chung'}</span>
          </button>
        </div>
      </div>

      <div className="field">
        <label className="field-label" htmlFor="profile-hobbies-note">
          Chia sẻ thêm về gu cá nhân, size quần áo hoặc màu yêu thích * (Bắt buộc)
        </label>
        <textarea
          id="profile-hobbies-note"
          className="textarea"
          placeholder="Ví dụ: Thích đồ tối giản, mùi gỗ ấm, áo size M, hay pha cà phê buổi sáng..."
          value={hobbiesNote}
          onChange={(e) => setHobbiesNote(e.target.value)}
          maxLength={800}
        />
      </div>

      <div className="field">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <span className="field-label">Danh sách gợi ý quà (Wishlist)</span>
            <p className="field-hint">
              Có thể thêm nhiều món kèm link Shopee/web để người tặng dễ tìm đúng món bạn thích.
            </p>
          </div>
          <button
            type="button"
            id="add-wishlist-item-btn"
            className="btn btn-outline btn-sm"
            onClick={addWishlistRow}
            disabled={wishlist.length >= 15}
          >
            <Plus size={15} />
            <span>Thêm món quà</span>
          </button>
        </div>

        <div className="wishlist-builder">
          {wishlist.length === 0 ? (
            <div
              style={{
                padding: '16px',
                borderRadius: 'var(--radius-md)',
                border: '1.5px dashed var(--border-strong)',
                color: 'var(--ink-muted)',
                fontSize: '0.92rem',
                textAlign: 'center',
              }}
            >
              Chưa có món quà nào trong wishlist. Bấm "Thêm món quà" để gợi ý cho Secret Santa nhé!
            </div>
          ) : (
            wishlist.map((item, idx) => (
              <div key={idx} className="wishlist-editor-row">
                <div className="wishlist-editor-head">
                  <span>Món gợi ý #{idx + 1}</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => removeWishlistRow(idx)}
                    aria-label={`Xóa món ${idx + 1}`}
                  >
                    <Trash2 size={15} />
                    <span>Xóa</span>
                  </button>
                </div>
                <div className="wishlist-editor-fields">
                  <input
                    type="text"
                    className="input"
                    placeholder="Tên món quà (bắt buộc) *"
                    value={item.title}
                    onChange={(e) =>
                      updateWishlistRow(idx, 'title', e.target.value)
                    }
                    maxLength={140}
                  />
                  <input
                    type="url"
                    className="input"
                    placeholder="Link tham khảo (https://... tuỳ chọn)"
                    value={item.url}
                    onChange={(e) =>
                      updateWishlistRow(idx, 'url', e.target.value)
                    }
                    maxLength={500}
                  />
                  <input
                    type="text"
                    className="input wishlist-editor-note"
                    placeholder="Ghi chú thêm: màu sắc, size, hương vị..."
                    value={item.note}
                    onChange={(e) =>
                      updateWishlistRow(idx, 'note', e.target.value)
                    }
                    maxLength={250}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="field">
        <label className="field-label" htmlFor="profile-dislikes">
          Điều không thích hoặc dị ứng * (Bắt buộc)
        </label>
        <input
          id="profile-dislikes"
          type="text"
          className="input"
          placeholder="Ví dụ: Dị ứng đậu phộng, không thích mùi hoa hồng nồng, không ăn được sầu riêng..."
          value={dislikes}
          onChange={(e) => setDislikes(e.target.value)}
          maxLength={500}
        />
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="alert alert-success" role="status" id="profile-save-success">
          <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{successMsg}</span>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: '12px',
          alignItems: 'center',
        }}
      >
        <button
          type="submit"
          id="save-profile-btn"
          className="btn btn-primary btn-lg"
          disabled={saving}
        >
          <Save size={17} />
          <span>{saving ? 'Đang lưu...' : 'Lưu hồ sơ & Wishlist'}</span>
        </button>

        {!hasPicked && (
          <button
            type="button"
            id="shortcut-to-pick-tab"
            className="btn btn-forest"
            onClick={onGoToPickTab}
          >
            <span>Đi chọn người Secret Santa</span>
            <ArrowRight size={17} />
          </button>
        )}
      </div>
    </form>
  );
}
