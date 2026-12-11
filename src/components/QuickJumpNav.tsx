import { useEffect, useState } from 'react';
import {
  ArrowUp,
  Award,
  CalendarDays,
  Gift,
  MessageCircleHeart,
} from 'lucide-react';

/**
 * Thuộc tính cho Thanh Điều Hướng Nhảy Nhanh (tối ưu trải nghiệm cuộn trang trên điện thoại).
 */
export interface QuickJumpNavProps {
  isLoggedIn: boolean;
  publicLettersCount: number;
}

type SectionKey = 'top' | 'info' | 'wallet' | 'play' | 'wall';

function scrollToFirstExistingId(ids: string[]) {
  for (const id of ids) {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
  }
}

/**
 * Thanh neo cố định ở đáy màn hình điện thoại (và góc phải trên máy tính) giúp người chơi
 * nhảy thẳng tới Khu Chơi, Ví Xu & Top 10, Lịch Tiệc hoặc Tường Thư Công Khai chỉ với 1 chạm.
 */
export function QuickJumpNav({
  isLoggedIn,
  publicLettersCount,
}: QuickJumpNavProps) {
  const [activeKey, setActiveKey] = useState<SectionKey>('top');

  useEffect(() => {
    const detectActiveSection = () => {
      const y = window.scrollY;
      if (y < 240) {
        setActiveKey('top');
        return;
      }

      const checkTop = (ids: string[]): number | null => {
        for (const id of ids) {
          const el = document.getElementById(id);
          if (el) {
            return el.getBoundingClientRect().top;
          }
        }
        return null;
      };

      const wallTop = checkTop(['tuong-bi-mat']);
      if (wallTop !== null && wallTop <= 240) {
        setActiveKey('wall');
        return;
      }

      const playTop = checkTop([
        'guest-workspace',
        'google-login-card',
      ]);
      if (playTop !== null && playTop <= 240) {
        setActiveKey('play');
        return;
      }

      const walletTop = checkTop([
        'my-wallet-card',
        'anonymous-top10-leaderboard',
        'secret-santa',
      ]);
      if (walletTop !== null && walletTop <= 240) {
        setActiveKey('wallet');
        return;
      }

      setActiveKey('info');
    };

    detectActiveSection();
    window.addEventListener('scroll', detectActiveSection, { passive: true });
    return () => window.removeEventListener('scroll', detectActiveSection);
  }, [isLoggedIn]);

  return (
    <nav
      className="quick-jump-dock"
      id="quick-jump-dock"
      aria-label="Chuyển nhanh tới từng phần trên trang"
    >
      <div className="quick-jump-dock-inner">
        <button
          type="button"
          id="quick-jump-info-btn"
          className={`quick-jump-btn ${activeKey === 'info' ? 'active' : ''}`}
          onClick={() =>
            scrollToFirstExistingId(['thong-tin-tiec', 'hanh-trinh'])
          }
        >
          <CalendarDays size={17} />
          <span>Lịch tiệc</span>
        </button>

        <button
          type="button"
          id="quick-jump-wallet-btn"
          className={`quick-jump-btn ${activeKey === 'wallet' ? 'active' : ''}`}
          onClick={() =>
            scrollToFirstExistingId([
              'my-wallet-card',
              'anonymous-top10-leaderboard',
              'secret-santa',
            ])
          }
        >
          <Award size={17} />
          <span>Ví &amp; Top</span>
        </button>

        <button
          type="button"
          id="quick-jump-play-btn"
          className={`quick-jump-btn primary-center ${activeKey === 'play' ? 'active' : ''}`}
          onClick={() =>
            scrollToFirstExistingId([
              'guest-workspace',
              'google-login-card',
              'secret-santa',
            ])
          }
        >
          <Gift size={17} />
          <span>{isLoggedIn ? 'Khu Chơi' : 'Đăng nhập'}</span>
        </button>

        <button
          type="button"
          id="quick-jump-wall-btn"
          className={`quick-jump-btn ${activeKey === 'wall' ? 'active' : ''}`}
          onClick={() => scrollToFirstExistingId(['tuong-bi-mat'])}
        >
          <MessageCircleHeart size={17} />
          <span>Tường Thư</span>
          {publicLettersCount > 0 && (
            <span className="quick-jump-count">{publicLettersCount}</span>
          )}
        </button>

        <button
          type="button"
          id="quick-jump-top-btn"
          className={`quick-jump-btn ${activeKey === 'top' ? 'active' : ''}`}
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <ArrowUp size={17} />
          <span>Lên đầu</span>
        </button>
      </div>
    </nav>
  );
}
