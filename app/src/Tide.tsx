// Halftone "tide": a field of dots whose size follows two currents of demand.
// Blue is the book; the teal ribbon inside it is the filled tranche.
// Drawn on a canvas so it can breathe slowly; static when reduced motion is on.
import { useEffect, useRef } from "react";
import { reduced } from "./motion.tsx";

const W = 1200;
const H = 620;
const STEP = 13;
const R = STEP * 0.5;

function band(y: number, c: number, core: number, fade: number) {
  const d = Math.abs(y - c);
  return d <= core ? 1 : Math.max(0, 1 - (d - core) / fade);
}
function hash(x: number, y: number) {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function draw(ctx: CanvasRenderingContext2D, time: number, intro: number, blue: string, teal: string) {
  ctx.clearRect(0, 0, W, H);
  const swell = Math.sin(time * 0.45);
  for (let x = STEP / 2; x < W; x += STEP) {
    const t = x / W;
    const shown = Math.min(1, Math.max(0, intro * 1.6 - t * 0.6)); // left-to-right reveal on load
    if (shown <= 0) continue;
    const c1 = H * (0.6 - 0.42 * Math.sin(Math.PI * t * 1.18)) + 9 * Math.sin(time * 0.7 + t * 5) + 6 * swell;
    const c2 = c1 + 46 + 10 * Math.sin(t * 9 + time * 0.9);
    const c3 = H * (0.86 - 0.3 * Math.sin(Math.PI * (t * 1.05 + 0.05))) + 8 * Math.sin(time * 0.55 - t * 4);
    const slope = Math.abs(Math.cos(Math.PI * t * 1.18)) * 1.6 + 1;
    const edge = Math.min(1, t * 6, (1 - t) * 10);
    for (let y = STEP / 2; y < H; y += STEP) {
      const b = Math.max(band(y, c1, 30 * slope, 70 * slope), 0.9 * band(y, c3, 16 * slope, 46 * slope) * Math.min(1, t * 1.6));
      const g = band(y, c2, 9 * slope, 24 * slope) * Math.min(1, t * 4) * Math.min(1, (1 - t) * 4);
      const v = Math.max(b, g) * (0.85 + 0.15 * hash(x, y)) * (0.35 + 0.65 * edge) * shown;
      const r = R * Math.pow(v, 1.1);
      if (r < 1.15) continue;
      ctx.fillStyle = g > b * 0.75 ? teal : blue;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 6.2832);
      ctx.fill();
    }
  }
}

export function Tide({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext("2d")!;
    const css = getComputedStyle(cv);
    const blue = css.getPropertyValue("--primary").trim() || "#1f5bd8";
    const teal = css.getPropertyValue("--accent").trim() || "#2ec4b6";
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * dpr;
    cv.height = H * dpr;
    ctx.scale(dpr, dpr);
    if (reduced()) {
      draw(ctx, 0, 1, blue, teal);
      return;
    }
    let raf = 0;
    let visible = true;
    let last = 0;
    const t0 = performance.now();
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(cv);
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden || now - last < 33) return; // ~30 fps is plenty for a slow swell
      last = now;
      const s = (now - t0) / 1000;
      draw(ctx, s, Math.min(1, s / 1.4), blue, teal);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, []);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}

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
