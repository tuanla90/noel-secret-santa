import { useState } from 'react';
import { Gift, LogOut, UserCheck } from 'lucide-react';
import { api } from '../api';
import type {
  GuestPublicSummary,
  MePayload,
  PublicStats,
  SecretHintPublic,
} from '../types';
import { GoogleLoginCard } from './GoogleLoginCard';
import { GuestProfileForm } from './GuestProfileForm';
import { PickRecipientBoard } from './PickRecipientBoard';
import { SecretMissionCard } from './SecretMissionCard';

interface SecretSantaSectionProps {
  eventTitle: string;
  googleClientId: string;
  guests: GuestPublicSummary[];
  stats: PublicStats;
  hobbyOptions: string[];
  me: MePayload | null;
  onMeChange: (me: MePayload | null) => void;
  onSharedHobbiesChange: (options: string[]) => void;
  onHintsUpdated: (hints: SecretHintPublic[]) => void;
  onRefreshOverview: () => Promise<void>;
}

/**
 * Khu vực trung tâm Wishlist & Secret Santa (đăng nhập chính chủ qua Google Sign-In).
 */
export function SecretSantaSection({
  eventTitle,
  googleClientId,
  guests,
  stats,
  hobbyOptions,
  me,
  onMeChange,
  onSharedHobbiesChange,
  onHintsUpdated,
  onRefreshOverview,
}: SecretSantaSectionProps) {
  const [activeTab, setActiveTab] = useState<'profile' | 'santa'>('profile');

  const progressPct =
    stats.totalActive > 0
      ? Math.round((stats.pickedCount / stats.totalActive) * 100)
      : 0;

  const handleAuthenticated = async (payload: MePayload) => {
    onMeChange(payload);
    onSharedHobbiesChange(payload.hobbyOptions);
    if (payload.assignment) {
      setActiveTab('santa');
    } else {
      setActiveTab('profile');
    }
    await onRefreshOverview();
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

  const verifiedMail = me?.guest.googleEmail || me?.guest.email || '';

  return (
    <section className="section santa-section" id="secret-santa">
      <div className="container">
        <div className="section-header">
          <p className="section-kicker">Góc Trao Quà Bí Mật</p>
          <h2 className="section-title">Wishlist &amp; Secret Santa</h2>
          <p className="section-desc">
            Đăng nhập bằng tài khoản Google (Gmail) để điền sở thích, gợi ý món quà muốn nhận, lấy Mã ID dán hộp quà và thực hiện checklist Secret Santa.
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
          <GoogleLoginCard
            googleClientId={googleClientId}
            guests={guests}
            onAuthenticated={handleAuthenticated}
          />
        ) : (
          <div className="workspace-shell" id="guest-workspace">
            <div className="workspace-topbar">
              <div>
                <div className="workspace-greeting">
                  Chào {me.guest.name}
                  {me.guest.nickname ? ` (${me.guest.nickname})` : ''}!
                </div>
                <div className="workspace-sub">
                  {verifiedMail ? `${verifiedMail} · ` : ''}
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
    </section>
  );
}
