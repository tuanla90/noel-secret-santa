import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { AdminPage } from './components/AdminPage';
import { AnonymousHintsWall } from './components/AnonymousHintsWall';
import { Header } from './components/Header';
import { HeroInvitation } from './components/HeroInvitation';
import { MilestoneAndInfo } from './components/MilestoneSection';
import { SecretSantaSection } from './components/SecretSantaSection';
import { SnowCanvas } from './components/SnowCanvas';
import type { MePayload, PublicOverviewResponse, SecretHintPublic } from './types';

function getCurrentPath(): string {
  if (typeof window === 'undefined') return '/';
  return window.location.pathname.startsWith('/admin') ? '/admin' : '/';
}

export function App() {
  const [route, setRoute] = useState<string>(() => getCurrentPath());
  const [snowEnabled, setSnowEnabled] = useState(true);
  const [overview, setOverview] = useState<PublicOverviewResponse | null>(null);
  const [me, setMe] = useState<MePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadOverview = useCallback(async () => {
    const data = await api.getOverview();
    setOverview(data);
    document.title =
      route === '/admin'
        ? `Quản lý — ${data.event.title}`
        : `${data.event.title} — Thiệp Mời & Secret Santa`;
  }, [route]);

  useEffect(() => {
    const onPopState = () => setRoute(getCurrentPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [ovRes, meRes] = await Promise.allSettled([
          api.getOverview(),
          api.getMe(),
        ]);
        if (!mounted) return;
        if (ovRes.status === 'fulfilled') {
          setOverview(ovRes.value);
        } else {
          setLoadError('Không thể tải dữ liệu thiệp mời từ máy chủ.');
        }
        if (meRes.status === 'fulfilled') {
          setMe(meRes.value);
        } else {
          setMe(null);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!overview) return;
    document.title =
      route === '/admin'
        ? `Quản lý — ${overview.event.title}`
        : `${overview.event.title} — Thiệp Mời & Secret Santa`;
  }, [route, overview]);

  const navigate = (path: string) => {
    const nextPath = path.startsWith('/admin') ? '/admin' : '/';
    if (nextPath !== route) {
      window.history.pushState({}, '', nextPath);
      setRoute(nextPath);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSharedHobbiesChange = (options: string[]) => {
    setOverview((prev) => (prev ? { ...prev, hobbyOptions: options } : prev));
  };

  const handleHintsUpdated = (hints: SecretHintPublic[]) => {
    setOverview((prev) => (prev ? { ...prev, hints } : prev));
  };

  const eventTitle = overview?.event.title || 'Đêm Giáng Sinh Ấm Áp';

  return (
    <>
      <SnowCanvas enabled={snowEnabled} />

      <Header
        eventTitle={eventTitle}
        snowEnabled={snowEnabled}
        onToggleSnow={() => setSnowEnabled((v) => !v)}
        currentGuestName={me?.guest.name}
        isAdminRoute={route === '/admin'}
        onNavigate={navigate}
      />

      {route === '/admin' ? (
        <main>
          <AdminPage onEventUpdated={loadOverview} />
        </main>
      ) : loading ? (
        <main className="container section">
          <div style={{ textAlign: 'center', padding: '56px 24px' }}>
            <p className="hero-kicker">Đang mở thiệp mời...</p>
            <p style={{ color: 'var(--ink-muted)' }}>
              Vui lòng đợi trong giây lát.
            </p>
          </div>
        </main>
      ) : loadError || !overview ? (
        <main className="container section">
          <div className="alert alert-error">
            <span>{loadError || 'Không tải được dữ liệu sự kiện.'}</span>
          </div>
        </main>
      ) : (
        <main>
          <HeroInvitation
            event={overview.event}
            isGuestLoggedIn={Boolean(me)}
          />
          <MilestoneAndInfo event={overview.event} />
          <SecretSantaSection
            eventTitle={overview.event.title}
            googleClientId={overview.googleClientId || ''}
            allowLocalDevLogin={Boolean(overview.allowLocalDevLogin)}
            guests={overview.guests}
            stats={overview.stats}
            hobbyOptions={overview.hobbyOptions}
            leaderboardTop10={
              overview.leaderboardTop10 || { frozen: false, top10: [] }
            }
            me={me}
            onMeChange={setMe}
            onSharedHobbiesChange={handleSharedHobbiesChange}
            onHintsUpdated={handleHintsUpdated}
            onRefreshOverview={loadOverview}
          />
          <AnonymousHintsWall hints={overview.hints} />
        </main>
      )}

      <footer className="site-footer">
        <div className="container">
          <p className="font-script" style={{ fontSize: '2rem', color: '#ffffff' }}>
            {eventTitle} — Chúc nhau một mùa Giáng Sinh an lành &amp; ấm áp
          </p>
          <div className="footer-links">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate('/');
              }}
            >
              Thiệp mời &amp; Secret Santa
            </a>
            <a
              href="/admin"
              onClick={(e) => {
                e.preventDefault();
                navigate('/admin');
              }}
            >
              Trang Quản Lý (Chủ tiệc)
            </a>
          </div>
        </div>
      </footer>
    </>
  );
}

export default App;
