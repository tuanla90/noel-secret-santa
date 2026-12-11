import { useState } from 'react';
import { BookOpen, Gift, LogOut, Sparkles, UserCheck } from 'lucide-react';
import { api } from '../api';
import type {
  AnonymousLeaderboardTop10,
  GuestPublicSummary,
  MePayload,
  PublicStats,
  SecretHintPublic,
} from '../types';
import { BlindBoxArena } from './BlindBoxArena';
import { EventsHub } from './EventsHub';
import { GoogleLoginCard } from './GoogleLoginCard';
import { GuestProfileForm } from './GuestProfileForm';
import { LeaderboardBanner } from './LeaderboardBanner';
import { SecretMissionCard } from './SecretMissionCard';

interface SecretSantaSectionProps {
  eventTitle: string;
  googleClientId: string;
  allowLocalDevLogin?: boolean;
  guests: GuestPublicSummary[];
  stats: PublicStats;
  hobbyOptions: string[];
  leaderboardTop10: AnonymousLeaderboardTop10;
  me: MePayload | null;
  onMeChange: (me: MePayload | null) => void;
  onSharedHobbiesChange: (options: string[]) => void;
  onHintsUpdated: (hints: SecretHintPublic[]) => void;
  onRefreshOverview: () => Promise<void>;
  onOpenRules?: () => void;
}

/**
 * Khu vực trung tâm Chuỗi Sự Kiện, Bảng Top 10 Ẩn Danh, Sàn Túi Mù & Nhiệm vụ Secret Santa.
 */
export function SecretSantaSection({
  eventTitle,
  googleClientId,
  allowLocalDevLogin,
  guests,
  stats,
  hobbyOptions,
  leaderboardTop10,
  me,
  onMeChange,
  onSharedHobbiesChange,
  onHintsUpdated,
  onRefreshOverview,
  onOpenRules,
}: SecretSantaSectionProps) {
  const [activeTab, setActiveTab] = useState<'profile' | 'santa' | 'events'>('profile');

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

  const handleMeUpdated = async (payload: MePayload) => {
    onMeChange(payload);
    onSharedHobbiesChange(payload.hobbyOptions);
    await onRefreshOverview();
  };

  const handleRefreshMe = async () => {
    const fresh = await api.getMe();
    onMeChange(fresh);
  };

  const verifiedMail = me?.guest.googleEmail || me?.guest.email || '';
  const effectiveLeaderboard = me?.leaderboardTop10 || leaderboardTop10;

  return (
    <section className="section santa-section" id="secret-santa">
      <div className="container">
        <div className="section-header">
          <p className="section-kicker">Chuỗi Sự Kiện &amp; Đua Top Bí Mật</p>
          <h2 className="section-title">Secret Santa &amp; Vòng Quay May Mắn 2026</h2>
          <p className="section-desc">
            Hoàn thành nhiệm vụ tích lũy Điểm Xếp Hạng đua Top 10 ẩn danh, dùng Xu Noel lọc sở thích và chinh phục các sự kiện bất ngờ khi BTC mở cổng!
          </p>
          {onOpenRules && (
            <div style={{ marginTop: '12px' }}>
              <button
                type="button"
                id="open-event-rules-banner-btn"
                className="btn btn-outline btn-sm"
                onClick={onOpenRules}
              >
                <BookOpen size={15} />
                <span>Xem Trang Thể Lệ Event &amp; Cơ Chế Tính Điểm</span>
              </button>
            </div>
          )}
        </div>

        <LeaderboardBanner
          leaderboard={effectiveLeaderboard}
          wallet={me?.wallet || null}
          myGuestId={me?.guest.id || null}
          mySantaRecipientId={me?.assignment?.recipient.id || null}
          hasIncomingSanta={Boolean(me?.events.whispers.hasIncomingSanta)}
          messageToSantaCost={me?.events.whispers.messageToSantaCost ?? 25}
          lettersToMySanta={me?.events.whispers.lettersToMySanta || []}
          guests={guests}
          onMeUpdated={me ? handleMeUpdated : undefined}
          onHintsUpdated={onHintsUpdated}
        />

        <div className="progress-summary">
          <div className="progress-metrics">
            <span>
              <strong>{stats.withWishlistCount}</strong>/{stats.totalActive} bạn đã khai hồ sơ
            </span>
            <span>
              <strong>{stats.pickedCount}</strong>/{stats.totalActive} cặp Secret Santa đã chốt ({progressPct}%)
            </span>
            <span>
              <strong>{stats.droppedOffCount}</strong>/{stats.totalActive} hộp quà chính đã nộp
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
            allowLocalDevLogin={allowLocalDevLogin}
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
                    ? `Mã hộp quà của bạn: ${me.assignment.giftCode} · Khám phá các Event đang mở để tích thêm Điểm & Xu!`
                    : 'Hoàn thành Hồ sơ chuẩn rồi vào Vòng Quay Secret Santa khi BTC mở cổng nhé!'}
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
                <span>1. Hồ sơ &amp; Wishlist</span>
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
                  {me.assignment
                    ? '2. Nhiệm vụ & Tủ quà Noel'
                    : '2. Vòng Quay Secret Santa'}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                id="tab-events-hub"
                aria-selected={activeTab === 'events'}
                className={`workspace-tab ${activeTab === 'events' ? 'active' : ''}`}
                onClick={() => setActiveTab('events')}
              >
                <Sparkles size={17} />
                <span>3. Sự Kiện Đang Mở</span>
              </button>
            </div>

            <div className="workspace-body">
              {activeTab === 'profile' ? (
                <GuestProfileForm
                  key={`${me.guest.id}-${me.guest.updatedAt}`}
                  guest={me.guest}
                  hobbyOptions={
                    me.hobbyOptions.length > 0 ? me.hobbyOptions : hobbyOptions
                  }
                  hasPicked={Boolean(me.assignment)}
                  profileCompletedRank={me.wallet.profileCompletedRank}
                  onUpdated={handleMeUpdated}
                  onSharedHobbyAdded={(opts) => {
                    onSharedHobbiesChange(opts);
                    onMeChange({ ...me, hobbyOptions: opts });
                  }}
                  onGoToPickTab={() => setActiveTab('santa')}
                />
              ) : activeTab === 'santa' ? (
                me.assignment ? (
                  <SecretMissionCard
                    eventTitle={eventTitle}
                    assignment={me.assignment}
                    myHints={me.myHints}
                    myCabinetDeclarations={me.myCabinetDeclarations || []}
                    mySponsorAmount={me.mySponsorAmount || 0}
                    onRefresh={handleRefreshMe}
                    onAssignmentUpdated={handleMeUpdated}
                    onHintsUpdated={onHintsUpdated}
                  />
                ) : (
                  <BlindBoxArena
                    arena={me.events.arena}
                    pool={me.pool}
                    wallet={me.wallet}
                    hobbyOptions={
                      me.hobbyOptions.length > 0 ? me.hobbyOptions : hobbyOptions
                    }
                    onMeUpdated={handleMeUpdated}
                  />
                )
              ) : (
                <EventsHub
                  events={me.events}
                  wallet={me.wallet}
                  assignment={me.assignment}
                  onGoToCabinetTab={
                    me.assignment ? () => setActiveTab('santa') : undefined
                  }
                  onOpenRules={onOpenRules}
                  onMeUpdated={handleMeUpdated}
                  onHintsUpdated={onHintsUpdated}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
