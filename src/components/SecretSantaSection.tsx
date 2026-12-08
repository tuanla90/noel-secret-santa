import { useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  Gift,
  KeyRound,
  LogOut,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type {
  GuestPublicSummary,
  MePayload,
  PublicStats,
  SecretHintPublic,
} from '../types';
import { matchesSearchQuery } from '../utils/text';
import { GuestProfileForm } from './GuestProfileForm';
import { PickRecipientBoard } from './PickRecipientBoard';
import { SecretMissionCard } from './SecretMissionCard';

interface SecretSantaSectionProps {
  eventTitle: string;
  guests: GuestPublicSummary[];
  stats: PublicStats;
  hobbyOptions: string[];
  me: MePayload | null;
  onMeChange: (me: MePayload | null) => void;
  onSharedHobbiesChange: (options: string[]) => void;
  onHintsUpdated: (hints: SecretHintPublic[]) => void;
  onRefreshOverview: () => Promise<void>;
}

const RSVP_SHORT: Record<string, string> = {
  attending: 'Tham gia',
  remote_gift: 'Gửi quà',
  unsure: 'Đang xếp lịch',
  pending: 'Chưa RSVP',
};

export function SecretSantaSection({
  eventTitle,
  guests,
  stats,
  hobbyOptions,
  me,
  onMeChange,
  onSharedHobbiesChange,
  onHintsUpdated,
  onRefreshOverview,
}: SecretSantaSectionProps) {
  const [searchGuest, setSearchGuest] = useState('');
  const [selectedGuest, setSelectedGuest] =
    useState<GuestPublicSummary | null>(null);
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState<'profile' | 'santa'>('profile');

  const filteredGuests = useMemo(() => {
    return guests.filter((g) => matchesSearchQuery(searchGuest, g.name, g.nickname));
  }, [guests, searchGuest]);

  const progressPct =
    stats.totalActive > 0
      ? Math.round((stats.pickedCount / stats.totalActive) * 100)
      : 0;

  const openAuthModal = (guest: GuestPublicSummary) => {
    setSelectedGuest(guest);
    setPin('');
    setConfirmPin('');
    setShowPin(false);
    setAuthError('');
  };

  const closeAuthModal = () => {
    setSelectedGuest(null);
    setPin('');
    setConfirmPin('');
    setAuthError('');
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuest) return;
    setAuthError('');

    const cleanPin = pin.trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      setAuthError('Mã PIN phải gồm đúng 4 chữ số (0–9).');
      return;
    }

    if (!selectedGuest.hasPin && cleanPin !== confirmPin.trim()) {
      setAuthError('Hai lần nhập mã PIN chưa khớp nhau.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const payload = selectedGuest.hasPin
        ? await api.loginGuest(selectedGuest.id, cleanPin)
        : await api.setupPin(selectedGuest.id, cleanPin);

      closeAuthModal();
      onMeChange(payload);
      onSharedHobbiesChange(payload.hobbyOptions);
      if (payload.assignment) {
        setActiveTab('santa');
      } else {
        setActiveTab('profile');
      }
      await onRefreshOverview();
    } catch (err) {
      setAuthError(
        err instanceof ApiError
          ? err.message
          : 'Không thể đăng nhập lúc này. Vui lòng thử lại.'
      );
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await api.logoutGuest();
    onMeChange(null);
    await onRefreshOverview();
  };

  const handleProfileUpdated = async (payload: MePayload) => {
    onMeChange(payload);
    onSharedHobbiesChange(payload.hobbyOptions);
    await onRefreshOverview();
  };

  const handleClaimed = async (payload: MePayload) => {
    onMeChange(payload);
    setActiveTab('santa');
    await onRefreshOverview();
  };

  const handleRefreshMe = async () => {
    const fresh = await api.getMe();
    onMeChange(fresh);
  };

  return (
    <section className="section santa-section" id="secret-santa">
      <div className="container">
        <div className="section-header">
          <p className="section-kicker">Góc Trao Quà Bí Mật</p>
          <h2 className="section-title">Wishlist &amp; Secret Santa</h2>
          <p className="section-desc">
            Chọn tên của bạn để điền sở thích, gợi ý món quà muốn nhận, lấy Mã ID dán hộp quà và thực hiện checklist Secret Santa.
          </p>
        </div>

        <div className="progress-summary">
          <div className="progress-metrics">
            <span>
              <strong>{stats.withWishlistCount}</strong>/{stats.totalActive} bạn đã ghi wishlist
            </span>
            <span>
              <strong>{stats.pickedCount}</strong>/{stats.totalActive} bạn đã chọn Secret Santa ({progressPct}%)
            </span>
            <span>
              <strong>{stats.droppedOffCount}</strong>/{stats.totalActive} hộp quà đã nộp
            </span>
          </div>
          <div className="progress-bar-track" aria-hidden="true">
            <div
              className="progress-bar-fill"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {!me ? (
          <div className="guest-selector-card" id="guest-selector-card">
            <div className="selector-toolbar">
              <div>
                <h3 style={{ fontSize: '1.3rem', fontWeight: 700 }}>
                  Bạn tên là gì trong danh sách?
                </h3>
                <p className="field-hint">
                  Lần đầu vào chỉ cần tự đặt mã PIN 4 số riêng tư để bảo vệ kết quả của riêng bạn.
                </p>
              </div>
              <div className="search-box">
                <Search size={16} className="search-box-icon" />
                <input
                  id="guest-search-input"
                  type="text"
                  className="input"
                  placeholder="Tìm tên của bạn..."
                  value={searchGuest}
                  onChange={(e) => setSearchGuest(e.target.value)}
                />
              </div>
            </div>

            <div className="field-hint" style={{ marginBottom: '10px' }}>
              Hiển thị <strong>{filteredGuests.length}</strong>/{guests.length} thành viên TT Data &amp; AIML (tìm có dấu hoặc không dấu đều được).
            </div>

            {filteredGuests.length === 0 ? (
              <p
                style={{
                  textAlign: 'center',
                  color: 'var(--ink-muted)',
                  padding: '24px 0',
                }}
              >
                Không tìm thấy tên phù hợp trong danh sách khách mời.
              </p>
            ) : (
              <div className="guest-name-grid">
                {filteredGuests.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    id={`guest-tile-${g.id}`}
                    className="guest-pick-tile"
                    onClick={() => openAuthModal(g)}
                  >
                    <div className="guest-tile-top">
                      <div>
                        <div className="guest-tile-name">{g.name}</div>
                        {g.nickname && (
                          <div className="guest-tile-nick">{g.nickname}</div>
                        )}
                      </div>
                      <span
                        className={
                          g.hasPin ? 'badge badge-neutral' : 'badge badge-burgundy'
                        }
                      >
                        <KeyRound size={12} />
                        <span>{g.hasPin ? 'Đã có PIN' : 'Mới'}</span>
                      </span>
                    </div>

                    <div className="guest-tile-meta">
                      <span>{RSVP_SHORT[g.rsvpStatus] || 'Chưa RSVP'}</span>
                      <span>
                        {g.hasWishlist ? 'Đã có wishlist' : 'Chưa ghi wishlist'}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="workspace-shell" id="guest-workspace">
            <div className="workspace-topbar">
              <div>
                <div className="workspace-greeting">
                  Chào {me.guest.name}
                  {me.guest.nickname ? ` (${me.guest.nickname})` : ''}!
                </div>
                <div className="workspace-sub">
                  {me.assignment
                    ? `Mã hộp quà của bạn: ${me.assignment.giftCode} · Có thể cập nhật wishlist bất cứ lúc nào.`
                    : 'Bạn chưa chọn người nhận quà · Có thể điền wishlist hoặc chọn ngay Secret Santa.'}
                </div>
              </div>

              <button
                type="button"
                id="guest-logout-btn"
                className="header-btn-light"
                onClick={handleLogout}
              >
                <LogOut size={15} />
                <span>Đổi tài khoản</span>
              </button>
            </div>

            <div className="workspace-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                id="tab-my-profile"
                aria-selected={activeTab === 'profile'}
                className={`workspace-tab ${activeTab === 'profile' ? 'active' : ''}`}
                onClick={() => setActiveTab('profile')}
              >
                <UserCheck size={17} />
                <span>Hồ sơ &amp; Wishlist của tôi</span>
              </button>

              <button
                type="button"
                role="tab"
                id="tab-secret-santa"
                aria-selected={activeTab === 'santa'}
                className={`workspace-tab ${activeTab === 'santa' ? 'active' : ''}`}
                onClick={() => setActiveTab('santa')}
              >
                <Gift size={17} />
                <span>
                  {me.assignment ? 'Nhiệm vụ & Checklist' : 'Chọn người Secret Santa'}
                </span>
              </button>
            </div>

            <div className="workspace-body">
              {activeTab === 'profile' ? (
                <GuestProfileForm
                  key={`${me.guest.id}-${me.guest.updatedAt}`}
                  guest={me.guest}
                  hobbyOptions={me.hobbyOptions.length > 0 ? me.hobbyOptions : hobbyOptions}
                  hasPicked={Boolean(me.assignment)}
                  onUpdated={handleProfileUpdated}
                  onSharedHobbyAdded={(opts) => {
                    onSharedHobbiesChange(opts);
                    onMeChange({ ...me, hobbyOptions: opts });
                  }}
                  onGoToPickTab={() => setActiveTab('santa')}
                />
              ) : me.assignment ? (
                <SecretMissionCard
                  eventTitle={eventTitle}
                  assignment={me.assignment}
                  myHints={me.myHints}
                  myCabinetDeclarations={me.myCabinetDeclarations || []}
                  mySponsorAmount={me.mySponsorAmount || 0}
                  onRefresh={handleRefreshMe}
                  onAssignmentUpdated={onMeChange}
                  onHintsUpdated={onHintsUpdated}
                />
              ) : me.pool ? (
                <PickRecipientBoard
                  myProfile={me.guest}
                  pool={me.pool}
                  onClaimed={handleClaimed}
                  onGoToProfileTab={() => setActiveTab('profile')}
                />
              ) : null}
            </div>
          </div>
        )}
      </div>

      {/* PIN Setup / Login Modal */}
      {selectedGuest && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-head">
              <div>
                <h3 className="modal-title">
                  {selectedGuest.hasPin
                    ? `Xin chào, ${selectedGuest.name}`
                    : `Tạo mã PIN cho ${selectedGuest.name}`}
                </h3>
                <p className="field-hint" style={{ marginTop: '4px' }}>
                  {selectedGuest.hasPin
                    ? 'Nhập mã PIN 4 chữ số của bạn để mở hồ sơ & Secret Santa.'
                    : 'Lần đầu truy cập: hãy tự đặt mã PIN 4 chữ số để bảo vệ kết quả của riêng bạn.'}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={closeAuthModal}
                aria-label="Đóng hộp thoại"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="form-stack">
              <div className="field">
                <label className="field-label" htmlFor="guest-pin-input">
                  {selectedGuest.hasPin ? 'Mã PIN 4 số' : 'Đặt mã PIN 4 số mới'}
                </label>
                <div className="pin-input-wrap">
                  <input
                    id="guest-pin-input"
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={4}
                    className="input pin-input"
                    placeholder="••••"
                    value={pin}
                    onChange={(e) =>
                      setPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                    autoFocus
                  />
                  <button
                    type="button"
                    className="pin-eye-btn"
                    onClick={() => setShowPin((v) => !v)}
                    aria-label={showPin ? 'Ẩn mã PIN' : 'Hiện mã PIN'}
                  >
                    {showPin ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {!selectedGuest.hasPin && (
                <div className="field">
                  <label className="field-label" htmlFor="guest-pin-confirm-input">
                    Nhập lại mã PIN 4 số
                  </label>
                  <input
                    id="guest-pin-confirm-input"
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={4}
                    className="input pin-input"
                    placeholder="••••"
                    value={confirmPin}
                    onChange={(e) =>
                      setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                  />
                </div>
              )}

              {authError && (
                <div className="alert alert-error" role="alert" id="guest-auth-error">
                  <span>{authError}</span>
                </div>
              )}

              {selectedGuest.hasPin && (
                <p className="field-hint">
                  Quên mã PIN? Nhắn chủ tiệc vào trang Quản lý để reset nhanh nhé.
                </p>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={closeAuthModal}
                  disabled={authSubmitting}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  id="guest-pin-submit-btn"
                  className="btn btn-primary"
                  disabled={authSubmitting}
                >
                  {authSubmitting
                    ? 'Đang xác thực...'
                    : selectedGuest.hasPin
                      ? 'Vào tài khoản'
                      : 'Tạo PIN & Tiếp tục'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
