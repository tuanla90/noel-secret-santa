import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { AdminPage } from './components/AdminPage';
import { AnonymousHintsWall } from './components/AnonymousHintsWall';
import { EventRulesPage } from './components/EventRulesPage';
import { Header } from './components/Header';
import { HeroInvitation } from './components/HeroInvitation';
import { MilestoneAndInfo } from './components/MilestoneSection';
import { QuickJumpNav } from './components/QuickJumpNav';
import { SecretSantaSection } from './components/SecretSantaSection';
import { SnowCanvas } from './components/SnowCanvas';
import type { MePayload, PublicOverviewResponse, SecretHintPublic } from './types';

type AppRoute = '/' | '/rules' | '/admin';

function resolveAppRoute(pathname: string): AppRoute {
  if (pathname.startsWith('/admin')) return '/admin';
  if (pathname.startsWith('/rules') || pathname.startsWith('/the-le')) {
    return '/rules';
  }
  return '/';
}

function getCurrentPath(): AppRoute {
  if (typeof window === 'undefined') return '/';
  return resolveAppRoute(window.location.pathname);
}

export function App() {
  const [route, setRoute] = useState<AppRoute>(() => getCurrentPath());
  const [snowEnabled, setSnowEnabled] = useState(true);
  const [overview, setOverview] = useState<PublicOverviewResponse | null>(null);
  const [me, setMe] = useState<MePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadOverview = useCallback(async () => {
    const data = await api.getOverview();
    setOverview(data);
  }, []);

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
        : route === '/rules'
          ? `Thể lệ Event — ${overview.event.title}`
          : `${overview.event.title} — Thiệp Mời & Secret Santa`;
  }, [route, overview]);

  const navigate = (path: string, scrollToId?: string) => {
    const nextRoute = resolveAppRoute(path);
    if (nextRoute !== route) {
      window.history.pushState({}, '', nextRoute);
      setRoute(nextRoute);
      if (!scrollToId) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
    if (scrollToId) {
      window.setTimeout(() => {
        document.getElementById(scrollToId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    }
  };

  const handleSharedHobbiesChange = (options: string[]) => {
    setOverview((prev) => (prev ? { ...prev, hobbyOptions: options } : prev));
  };

  const handleHintsUpdated = (hints: SecretHintPublic[]) => {
    setOverview((prev) => (prev ? { ...prev, hints } : prev));
  };

  const eventTitle = overview?.event.title || 'Đêm Giáng Sinh Ấm Áp';

  const showQuickDock = route === '/' && !loading && Boolean(overview);

  return (
    <div className={showQuickDock ? 'has-quick-jump-dock' : undefined}>
      <SnowCanvas enabled={snowEnabled} />

      <Header
        eventTitle={eventTitle}
        snowEnabled={snowEnabled}
        onToggleSnow={() => setSnowEnabled((v) => !v)}
        currentGuestName={me?.guest.name}
        currentRoute={route}
        onNavigate={(p) => navigate(p)}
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
      ) : route === '/rules' ? (
        <main>
          <EventRulesPage
            eventTitle={overview.event.title}
            phases={overview.phases}
            onRefresh={loadOverview}
            onGoHome={() => navigate('/')}
            onGoParticipate={() => navigate('/', 'secret-santa')}
          />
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
            onOpenRules={() => navigate('/rules')}
          />
          <AnonymousHintsWall hints={overview.hints} />
        </main>
      )}

      {showQuickDock && overview && (
        <QuickJumpNav
          isLoggedIn={Boolean(me)}
          publicLettersCount={overview.hints.length}
        />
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
              href="/rules"
              onClick={(e) => {
                e.preventDefault();
                navigate('/rules');
              }}
            >
              Thể lệ Event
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
    </div>
  );
}

export default App;
