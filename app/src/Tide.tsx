// Halftone "tide": a field of dots whose size follows two bands of demand.
// Blue is the book; the teal ribbon inside it is the filled tranche.
import { memo } from "react";

const W = 1200;
const H = 620;
const STEP = 13;
const R = STEP * 0.5;

function band(y: number, c: number, core: number, fade: number) {
  const d = Math.abs(y - c);
  if (d <= core) return 1;
  return Math.max(0, 1 - (d - core) / fade);
}

// small deterministic noise so the dots feel printed, not plotted
function hash(x: number, y: number) {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export const Tide = memo(function Tide({ className }: { className?: string }) {
  const dots: { x: number; y: number; r: number; teal: boolean }[] = [];
  for (let x = STEP / 2; x < W; x += STEP) {
    const t = x / W;
    // the swell: rises from the left, crests, then falls steeply to the lower right
    const c1 = H * (0.6 - 0.42 * Math.sin(Math.PI * t * 1.18));
    // teal ribbon (the filled tranche) riding inside the swell
    const c2 = c1 + 46 + 10 * Math.sin(t * 9);
    // a second, thinner current underneath
    const c3 = H * (0.86 - 0.3 * Math.sin(Math.PI * (t * 1.05 + 0.05)));
    const slope = Math.abs(Math.cos(Math.PI * t * 1.18)) * 1.6 + 1; // thicken vertically where the swell is steep
    const edge = Math.min(1, t * 6, (1 - t) * 10);
    for (let y = STEP / 2; y < H; y += STEP) {
      const b = Math.max(band(y, c1, 30 * slope, 70 * slope), 0.9 * band(y, c3, 16 * slope, 46 * slope) * Math.min(1, t * 1.6));
      const g = band(y, c2, 9 * slope, 24 * slope) * Math.min(1, t * 4) * Math.min(1, (1 - t) * 4);
      const v = Math.max(b, g) * (0.85 + 0.15 * hash(x, y)) * (0.35 + 0.65 * edge);
      const r = R * Math.pow(v, 1.1);
      if (r < 1.15) continue;
      dots.push({ x, y, r, teal: g > b * 0.75 });
    }
  }
  return (
    <svg className={className} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMaxYMid meet" aria-hidden="true">
      <g fill="var(--primary)">{dots.filter((d) => !d.teal).map((d, i) => <circle key={i} cx={d.x} cy={d.y} r={d.r} />)}</g>
      <g fill="var(--accent)">{dots.filter((d) => d.teal).map((d, i) => <circle key={i} cx={d.x} cy={d.y} r={d.r} />)}</g>
    </svg>
  );
});

export function Spark({ style }: { style?: React.CSSProperties }) {
  return (
    <svg className="spark" style={style} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="2.5" r="1.6" />
      <circle cx="12" cy="21.5" r="1.6" />
      <circle cx="2.5" cy="12" r="1.6" />
      <circle cx="21.5" cy="12" r="1.6" />
    </svg>
  );
}

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="logo">
      <rect width="64" height="64" rx="15" fill="var(--primary)" />
      <g transform="translate(17.5 14.5) scale(0.168)" fill="#fff">
        <path d="M0 0L85 55H172V118H85L0 102Z" />
        <path d="M85 126A62 40 0 0 0 85 206Z" />
      </g>
    </svg>
  );
}
