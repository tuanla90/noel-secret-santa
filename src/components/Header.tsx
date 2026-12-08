import { Gift, Settings, Snowflake, UserCheck } from 'lucide-react';

interface HeaderProps {
  eventTitle: string;
  snowEnabled: boolean;
  onToggleSnow: () => void;
  currentGuestName?: string;
  isAdminRoute?: boolean;
  onNavigate: (path: string) => void;
}

export function Header({
  eventTitle,
  snowEnabled,
  onToggleSnow,
  currentGuestName,
  isAdminRoute,
  onNavigate,
}: HeaderProps) {
  return (
    <header className="site-header">
      <div className="container header-inner">
        <a
          href="/"
          className="brand-mark"
          id="nav-brand-home"
          onClick={(e) => {
            if (isAdminRoute) {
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

        {!isAdminRoute && (
          <nav className="header-nav" aria-label="Điều hướng chính">
            <a href="#hanh-trinh">Hành trình</a>
            <a href="#thong-tin-tiec">Thông tin</a>
            <a href="#secret-santa">Secret Santa</a>
            <a href="#tuong-bi-mat">Bí mật nhỏ</a>
          </nav>
        )}

        <div className="header-actions">
          {!isAdminRoute && currentGuestName && (
            <a
              href="#secret-santa"
              className="header-user-pill"
              id="header-guest-badge"
              title="Hồ sơ & Secret Santa của bạn"
            >
              <UserCheck size={14} />
              <span>{currentGuestName}</span>
            </a>
          )}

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

          {!isAdminRoute ? (
            <a
              href="/admin"
              id="nav-admin-link"
              className="header-btn-light"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/admin');
              }}
              title="Quản lý danh sách khách & tra mã hộp quà"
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
