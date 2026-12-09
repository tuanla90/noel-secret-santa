import { BookOpen, Gift, Settings, Snowflake, UserCheck } from 'lucide-react';

interface HeaderProps {
  eventTitle: string;
  snowEnabled: boolean;
  onToggleSnow: () => void;
  currentGuestName?: string;
  currentRoute: '/' | '/rules' | '/admin';
  onNavigate: (path: string) => void;
}

/**
 * Thanh điều hướng đầu trang hỗ trợ chuyển nhanh giữa Thiệp mời, Trang Thể lệ Event và Trang Quản lý.
 */
export function Header({
  eventTitle,
  snowEnabled,
  onToggleSnow,
  currentGuestName,
  currentRoute,
  onNavigate,
}: HeaderProps) {
  const isHome = currentRoute === '/';

  return (
    <header className="site-header">
      <div className="container header-inner">
        <a
          href="/"
          className="brand-mark"
          id="nav-brand-home"
          onClick={(e) => {
            if (!isHome) {
              e.preventDefault();
              onNavigate('/');
            }
          }}
        >
          <span className="brand-seal" aria-hidden="true">
            <Gift size={17} />
          </span>
          <span className="brand-title-text">
            {eventTitle || 'Đêm Giáng Sinh Ấm Áp'}
          </span>
        </a>

        {isHome && (
          <nav className="header-nav" aria-label="Điều hướng chính">
            <a href="#hanh-trinh">Hành trình</a>
            <a href="#thong-tin-tiec">Thông tin</a>
            <a href="#secret-santa">Secret Santa</a>
            <a href="#tuong-bi-mat">Bí mật nhỏ</a>
          </nav>
        )}

        <div className="header-actions">
          {currentGuestName && currentRoute !== '/admin' && (
            <a
              href="/#secret-santa"
              className="header-user-pill"
              id="header-guest-badge"
              title="Hồ sơ & Secret Santa của bạn"
              onClick={(e) => {
                if (!isHome) {
                  e.preventDefault();
                  onNavigate('/');
                }
              }}
            >
              <UserCheck size={14} />
              <span>{currentGuestName}</span>
            </a>
          )}

          <a
            href="/rules"
            id="nav-rules-link"
            className="header-btn-light"
            aria-current={currentRoute === '/rules' ? 'page' : undefined}
            style={
              currentRoute === '/rules'
                ? { background: 'rgba(255, 255, 255, 0.26)', fontWeight: 800 }
                : undefined
            }
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/rules');
            }}
            title="Xem thể lệ các sự kiện đang mở và cơ chế tính điểm"
          >
            <BookOpen size={15} />
            <span>Thể lệ Event</span>
          </a>

          <button
            type="button"
            id="toggle-snow-btn"
            className="header-btn-light"
            onClick={onToggleSnow}
            aria-pressed={snowEnabled}
            aria-label={snowEnabled ? 'Tắt hiệu ứng tuyết rơi' : 'Bật hiệu ứng tuyết rơi'}
            title={snowEnabled ? 'Tắt hiệu ứng tuyết rơi' : 'Bật hiệu ứng tuyết rơi'}
          >
            <Snowflake size={15} />
            <span className="snow-btn-label">
              {snowEnabled ? 'Tắt tuyết' : 'Tuyết rơi'}
            </span>
          </button>

          {currentRoute !== '/admin' ? (
            <a
              href="/admin"
              id="nav-admin-link"
              className="header-btn-light"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/admin');
              }}
              title="Quản lý danh sách khách & điều phối sự kiện"
            >
              <Settings size={15} />
              <span>Quản lý</span>
            </a>
          ) : (
            <a
              href="/"
              id="nav-back-home"
              className="header-btn-light"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/');
              }}
            >
              Xem thiệp mời
            </a>
          )}
        </div>
      </div>
    </header>
  );
}
