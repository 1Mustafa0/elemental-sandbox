/** Night falls over the village, and whatever burns or shines holds it back. */
import { moonLight, moonPhase } from './dayTicks';
import type { Grid } from './grid';
import { MAT } from '../types/sandbox';

interface Light { x: number; y: number; r: number; glow: number; colour: string }

const WARM = '255,140,50';
const lit: Light[] = [];

/** Something drawn this frame that shines: cell units, reach in cells, strength of its tint. */
export function addLight(x: number, y: number, r: number, glow = 0.18, colour = WARM): void {
  if (lit.length < 160) lit.push({ x, y, r, glow, colour });
}

const BUCKET = 8;

/** Burning and molten cells, gathered into one light per patch so a forest fire stays cheap. */
function flames(grid: Grid, tick: number): Light[] {
  const { width: w, height: h, type } = grid;
  const across = Math.ceil(w / BUCKET);
  const found = new Map<number, { n: number; x: number; y: number; blue: number }>();
  for (let i = 0; i < w * h; i++) {
    const id = type[i];
    if (id !== MAT.FIRE && id !== MAT.BLUE_FIRE && id !== MAT.LAVA) continue;
    const x = i % w;
    const y = (i - x) / w;
    const key = Math.floor(y / BUCKET) * across + Math.floor(x / BUCKET);
    let p = found.get(key);
    if (!p) found.set(key, (p = { n: 0, x: 0, y: 0, blue: 0 }));
    p.n++;
    p.x += x + 0.5;
    p.y += y + 0.5;
    if (id === MAT.BLUE_FIRE) p.blue++;
  }
  return [...found].map(([key, p]) => ({
    x: p.x / p.n,
    y: p.y / p.n,
    // a bigger blaze reaches further, and every flame flickers to its own beat
    r: (16 + Math.sqrt(p.n) * 4) * (1 + Math.sin(tick * 0.35 + key * 1.7) * 0.05),
    glow: Math.min(0.34, 0.12 + p.n * 0.008),
    colour: p.blue * 2 > p.n ? '80,150,255' : WARM,
  }));
}

let shade: HTMLCanvasElement | undefined;
let tint: HTMLCanvasElement | undefined;

export function drawNight(c: CanvasRenderingContext2D, grid: Grid, tick: number, dark: number, sx: number, sy: number): void {
  if (dark <= 0 || typeof document === 'undefined') {
    lit.length = 0;
    return;
  }
  const { width: w, height: h } = grid;
  const lights = [...lit, ...flames(grid, tick)];
  lit.length = 0;
  // the dark is worked out at half the grid's size and stretched: soft edges, little work
  shade ??= document.createElement('canvas');
  const sw = Math.ceil(w / 2);
  const sh = Math.ceil(h / 2);
  if (shade.width !== sw || shade.height !== sh) {
    shade.width = sw;
    shade.height = sh;
  }
  const s = shade.getContext('2d')!;
  s.globalCompositeOperation = 'source-over';
  s.clearRect(0, 0, sw, sh);
  const sky = s.createLinearGradient(0, 0, 0, sh);
  sky.addColorStop(0, `rgba(3,5,24,${(dark * 0.74).toFixed(3)})`);
  sky.addColorStop(1, `rgba(6,10,36,${(dark * 0.66).toFixed(3)})`);
  s.fillStyle = sky;
  // a bright moon takes the edge off the dark
  const phase = moonPhase(tick);
  s.globalAlpha = 1 - 0.22 * moonLight(phase);
  s.fillRect(0, 0, sw, sh);
  s.globalAlpha = 1;
  s.globalCompositeOperation = 'destination-out';
  for (const l of lights) {
    const g = s.createRadialGradient(l.x / 2, l.y / 2, 0, l.x / 2, l.y / 2, l.r / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.97)');
    g.addColorStop(0.45, 'rgba(0,0,0,0.7)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    s.fillStyle = g;
    s.fillRect((l.x - l.r) / 2, (l.y - l.r) / 2, l.r, l.r);
  }
  tint ??= document.createElement('canvas');
  if (tint.width !== sw || tint.height !== sh) {
    tint.width = sw;
    tint.height = sh;
  }
  const t = tint.getContext('2d')!;
  t.clearRect(0, 0, sw, sh);
  t.globalCompositeOperation = 'lighter';
  // the colour of the flame on everything near it
  for (const l of lights) {
    const g = t.createRadialGradient(l.x / 2, l.y / 2, 0, l.x / 2, l.y / 2, (l.r * 0.75) / 2);
    g.addColorStop(0, `rgba(${l.colour},${(l.glow * dark).toFixed(3)})`);
    g.addColorStop(1, `rgba(${l.colour},0)`);
    t.fillStyle = g;
    t.fillRect((l.x - l.r) / 2, (l.y - l.r) / 2, l.r, l.r);
  }
  c.save();
  c.imageSmoothingEnabled = true;
  c.drawImage(shade, 0, 0, sw * 2 * sx, sh * 2 * sy);
  c.globalCompositeOperation = 'lighter';
  c.drawImage(tint, 0, 0, sw * 2 * sx, sh * 2 * sy);
  c.globalCompositeOperation = 'source-over';
  c.scale(sx, sy);
  // stars in the open sky, and a crescent moon
  const open = (x: number, y: number) => grid.type[Math.floor(y) * w + Math.floor(x)] === MAT.EMPTY;
  for (let k = 0; k < 90; k++) {
    const x = (k * 97.31 + 13) % w;
    const y = (k * 41.77 + 7) % (h * 0.34);
    if (!open(x, y)) continue;
    const twinkle = 0.55 + 0.45 * Math.sin(tick * 0.04 + k);
    c.fillStyle = `rgba(230,236,255,${(dark * dark * twinkle).toFixed(3)})`;
    c.fillRect(x, y, k % 7 ? 0.45 : 0.8, k % 7 ? 0.45 : 0.8);
  }
  const mx = w * 0.82;
  const my = h * 0.13;
  if (open(mx, my)) drawMoon(c, mx, my, 4, phase, dark);
  c.restore();
}

/** The moon as it stands tonight: lit from the right while it waxes, from the left as it wanes. */
function drawMoon(c: CanvasRenderingContext2D, x: number, y: number, r: number, phase: number, dark: number): void {
  c.save();
  c.globalAlpha = dark;
  c.translate(x, y);
  // the unlit face is only just there
  c.fillStyle = 'rgba(110,118,160,0.35)';
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  c.fill();
  if (phase > 0.5) c.scale(-1, 1);
  // how far the edge of the shadow bulges: to the right for a crescent, to the left past half
  const edge = Math.cos(2 * Math.PI * phase);
  c.fillStyle = '#eef0d8';
  c.beginPath();
  c.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
  c.ellipse(0, 0, Math.abs(edge) * r, r, 0, Math.PI / 2, -Math.PI / 2, edge > 0);
  c.fill();
  c.restore();
}
