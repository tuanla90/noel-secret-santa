import { useEffect, useRef } from 'react';

interface SnowCanvasProps {
  enabled: boolean;
}

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  alpha: number;
  phase: number;
  tint: 'snow' | 'blush' | 'gold';
}

export function SnowCanvas({ enabled }: SnowCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!enabled) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const count = width < 640 ? 30 : 48;
    const tints: Flake['tint'][] = ['snow', 'snow', 'blush', 'gold'];

    const flakes: Flake[] = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.5 + Math.random() * 2.5,
      vy: 0.4 + Math.random() * 0.65,
      vx: (Math.random() - 0.5) * 0.35,
      alpha: 0.32 + Math.random() * 0.42,
      phase: Math.random() * Math.PI * 2,
      tint: tints[i % tints.length],
    }));

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const tick = () => {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        f.y += f.vy;
        f.x += f.vx + Math.sin(f.y * 0.012 + f.phase) * 0.22;
        if (f.y > height + 10) {
          f.y = -10;
          f.x = Math.random() * width;
        }
        if (f.x > width + 10) f.x = -10;
        if (f.x < -10) f.x = width + 10;

        if (f.tint === 'blush') {
          ctx.fillStyle = `rgba(224, 155, 162, ${f.alpha * 0.55})`;
        } else if (f.tint === 'gold') {
          ctx.fillStyle = `rgba(242, 183, 5, ${f.alpha * 0.45})`;
        } else {
          ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha * 0.85})`;
        }
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      animId = window.requestAnimationFrame(tick);
    };

    animId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
    };
  }, [enabled]);

  if (!enabled) return null;
  return <canvas ref={canvasRef} className="snow-canvas" aria-hidden="true" />;
}
