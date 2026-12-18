import {useEffect, useRef} from 'react';

interface Flake {
  x: number;
  y: number;
  r: number;
  v: number;
  s: number;
  o: number;
}

export function SnowCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const parent = canvas.parentElement;
    if (!parent) return;

    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];
    let rafId = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const size = () => {
      const rect = parent.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(90, width / 14));
      flakes = Array.from({length: count}, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.2 + Math.random() * 3,
        v: 0.3 + Math.random() * 0.9,
        s: Math.random() * Math.PI * 2,
        o: 0.35 + Math.random() * 0.5,
      }));
    };

    const tick = () => {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        f.y += f.v;
        f.s += 0.012;
        f.x += Math.sin(f.s) * 0.4;
        if (f.y > height + 5) {
          f.y = -5;
          f.x = Math.random() * width;
        }
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(233, 184, 114, ${f.o})`;
        ctx.fill();
      }
      rafId = window.requestAnimationFrame(tick);
    };

    size();
    window.addEventListener('resize', size);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('resize', size);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-1 h-full w-full"
      aria-hidden="true"
    />
  );
}
