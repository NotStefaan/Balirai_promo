import {useEffect, useRef, useState} from 'react';

const BULB_COLORS = ['#F0B25E', '#D93A2B', '#5E9A4F', '#F7D488', '#C8631E'];

interface BulbPoint {
  x: number;
  y: number;
  color: string;
  delay: number;
}

export function Garland() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [geometry, setGeometry] = useState<{width: number; path: string; bulbs: BulbPoint[]}>({
    width: 1200,
    path: '',
    bulbs: [],
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let timer: number | undefined;

    const build = () => {
      const w = el.clientWidth || 1200;
      const seg = Math.max(90, Math.min(160, w / 8));
      const n = Math.ceil(w / seg);
      let path = '';
      const bulbs: BulbPoint[] = [];
      let k = 0;

      for (let i = 0; i < n; i++) {
        const x0 = i * seg;
        const x1 = (i + 1) * seg;
        const cx = (x0 + x1) / 2;
        const y0 = 6;
        const cy = 40;
        const y1 = 6;

        path += `${i === 0 ? `M${x0} ${y0}` : ''} Q${cx} ${cy} ${x1} ${y1}`;

        const cnt = 3;
        for (let j = 1; j <= cnt; j++) {
          const t = j / (cnt + 1);
          const x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1;
          const y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1;
          bulbs.push({
            x,
            y,
            color: BULB_COLORS[k % BULB_COLORS.length],
            delay: ((k + 1) % 5) * 0.45,
          });
          k += 1;
        }
      }

      setGeometry({width: w, path, bulbs});
    };

    build();

    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(build, 150);
    };

    window.addEventListener('resize', onResize);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="pointer-events-none absolute top-0 left-0 z-4 h-[86px] w-full"
      aria-hidden="true"
    >
      {geometry.path && (
        <svg
          viewBox={`0 0 ${geometry.width} 86`}
          preserveAspectRatio="none"
          className="h-full w-full overflow-visible"
        >
          <path
            d={geometry.path}
            fill="none"
            stroke="#6b5a48"
            strokeWidth="2"
            strokeLinecap="round"
          />
          {geometry.bulbs.map((bulb, idx) => (
            <g
              key={idx}
              className="garland-bulb"
              style={{animationDelay: `${bulb.delay}s`}}
            >
              <rect x={bulb.x - 3} y={bulb.y} width="6" height="7" rx="1.5" fill="#6b5a48" />
              <ellipse cx={bulb.x} cy={bulb.y + 16} rx="6" ry="9" fill={bulb.color} />
              <ellipse
                cx={bulb.x}
                cy={bulb.y + 16}
                rx="14"
                ry="16"
                fill={bulb.color}
                opacity="0.16"
              />
              <ellipse
                cx={bulb.x - 2}
                cy={bulb.y + 12}
                rx="1.8"
                ry="3"
                fill="#fff"
                opacity="0.6"
              />
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}
