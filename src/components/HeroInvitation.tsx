import { useEffect, useState } from 'react';
import { Gift } from 'lucide-react';
import type { EventSettings } from '../types';
import { ChibiHeroScene, SnowflakeWaveDivider } from './ChibiIllustrations';

interface HeroInvitationProps {
  event: EventSettings;
  isGuestLoggedIn: boolean;
}

interface CountdownParts {
  isPast: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

function getCountdown(isoDate: string, nowMs: number): CountdownParts {
  const target = Date.parse(isoDate);
  if (Number.isNaN(target)) {
    return { isPast: false, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  const diff = target - nowMs;
  if (diff <= 0) {
    return { isPast: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { isPast: false, days, hours, minutes, seconds };
}

export function HeroInvitation({ event, isGuestLoggedIn }: HeroInvitationProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const countdown = getCountdown(event.eventDate, nowMs);
  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <section className="hero-snow-band" id="hero-invitation">
      <div className="container">
        <div className="hero-centered">
          <p className="hero-kicker">Thiệp Mời Tiệc Giáng Sinh &amp; Secret Santa</p>
          <h1 className="hero-title">{event.title}</h1>
          {event.subtitle && <p className="hero-subtitle">{event.subtitle}</p>}
          <p className="hero-welcome">{event.welcomeMessage}</p>

          {countdown.isPast ? (
            <div className="countdown-live-note" id="countdown-live-status">
              Buổi tiệc Giáng Sinh đang diễn ra — Chúc cả nhà thật nhiều niềm vui!
            </div>
          ) : (
            <div
              className="countdown-strip"
              id="event-countdown"
              aria-label="Đếm ngược tới giờ khai tiệc"
            >
              <div className="countdown-box">
                <span className="countdown-num">{countdown.days}</span>
                <span className="countdown-label">Ngày</span>
              </div>
              <div className="countdown-box">
                <span className="countdown-num">{pad(countdown.hours)}</span>
                <span className="countdown-label">Giờ</span>
              </div>
              <div className="countdown-box">
                <span className="countdown-num">{pad(countdown.minutes)}</span>
                <span className="countdown-label">Phút</span>
              </div>
              <div className="countdown-box">
                <span className="countdown-num">{pad(countdown.seconds)}</span>
                <span className="countdown-label">Giây</span>
              </div>
            </div>
          )}

          <div className="hero-cta-row">
            <a
              href="#secret-santa"
              id="hero-cta-secret-santa"
              className="btn btn-primary btn-lg"
            >
              <Gift size={18} />
              <span>
                {isGuestLoggedIn
                  ? 'Vào góc Secret Santa của tôi'
                  : 'Đăng Ký & Chọn Secret Santa'}
              </span>
            </a>
            <a href="#hanh-trinh" className="btn btn-outline btn-lg">
              Xem các mốc Noel
            </a>
          </div>
        </div>

        <div className="chibi-hero-wrap">
          <ChibiHeroScene />
        </div>
      </div>

      <SnowflakeWaveDivider />
    </section>
  );
}
