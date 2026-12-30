/** How the weather looks: clouds, falling rain and snow, lightning, puddles and lying snow. */
import { MAT } from '../types/sandbox';
import type { Grid } from './grid';
import { strikeAt, type Climate } from './weather';

type Ctx = CanvasRenderingContext2D;

const through = new Set<number>([MAT.EMPTY, MAT.SMOKE, MAT.STEAM, MAT.FIRE]);
const hash = (n: number, m: number): number => (Math.imul(n, m) >>> 7) % 65521;

export function drawSky(ctx: Ctx, grid: Grid, air: Climate, tick: number, sx: number, sy: number): void {
  const { sky, cloud, snow, wet, power, wind, storm, bow } = air;
  if (sky === 'clear' && cloud <= 0 && snow <= 0 && wet <= 0 && bow <= 0) return;
  const { type, width: w, height: h } = grid;
  const tops = new Int16Array(w).fill(h);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      if (through.has(type[y * w + x])) continue;
      tops[x] = y;
      break;
    }
  }
  // simulation time, so the weather keeps pace with the speed button
  const now = tick / 60;
  ctx.save();
  ctx.scale(sx, sy);

  // the light goes as the clouds close over
  if (cloud > 0) {
    ctx.fillStyle = sky === 'snow' ? `rgba(200,212,240,${(0.13 * cloud).toFixed(3)})` : `rgba(20,26,48,${((storm ? 0.34 : 0.17) * cloud).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }
  if (bow > 0) {
    const colors = ['#ff5a5a', '#ffa23a', '#ffe45a', '#5ad26a', '#4aa8ff', '#6a6aff', '#b56aff'];
    ctx.globalAlpha = 0.32 * bow;
    ctx.lineWidth = 1.6;
    colors.forEach((color, k) => {
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 1.05, h * 0.92 - k * 1.6, Math.PI, 0);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }
  // banks of cloud drifting with the wind, never drawn through a mountain
  if (cloud > 0) {
    const shade = storm ? '70,74,96' : sky === 'snow' ? '214,220,236' : '150,158,182';
    for (let k = 0; k < Math.ceil((w / 36) * (0.4 + cloud)); k++) {
      const x = ((((hash(k + 3, 0x85ebca6b) % w) + now * (3 + wind * 14) * (1 + (k % 3) * 0.3)) % (w + 50)) + w + 50) % (w + 50) - 25;
      const y = 3 + (k % 4) * 3.5;
      if (tops[Math.max(0, Math.min(w - 1, Math.round(x)))] < y + 8) continue;
      ctx.fillStyle = `rgba(${shade},${(0.55 * cloud).toFixed(3)})`;
      ctx.beginPath();
      for (const [dx, dy, r] of [[-11, 1, 5], [-4, -1.5, 7.5], [5, -0.5, 6.5], [12, 1.5, 4.5]]) {
        ctx.moveTo(x + dx + r, y + dy);
        ctx.ellipse(x + dx, y + dy, r, r * 0.55, 0, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }
  // water standing in the hollows
  if (wet > 0.05 && sky !== 'snow') {
    ctx.fillStyle = `rgba(95,165,240,${(0.75 * Math.min(1, wet * 1.5)).toFixed(3)})`;
    for (let x = 6; x < w - 6; x++) {
      const y = tops[x];
      if (y >= h) continue;
      const id = type[y * w + x];
      if (id !== MAT.SOIL && id !== MAT.WET_SOIL && id !== MAT.STONE) continue;
      // the lowest rim to either side decides how deep the puddle can stand
      let left = y;
      let right = y;
      for (let r = 1; r <= 6; r++) {
        left = Math.min(left, tops[x - r]);
        right = Math.min(right, tops[x + r]);
      }
      const depth = Math.min(y - Math.max(left, right), 2.5) * wet;
      if (depth > 0.15) ctx.fillRect(x, y - depth, 1.05, depth);
    }
  }
  // snow lying, deeper as the winter goes on
  if (snow > 0.02) {
    for (let x = 0; x < w; x++) {
      const y = tops[x];
      if (y >= h || type[y * w + x] === MAT.WATER) continue;
      const deep = snow * (1.4 + (hash(x + 1, 0x9e3779b1) % 5) * 0.12);
      ctx.fillStyle = 'rgba(244,248,255,0.95)';
      ctx.fillRect(x, y - deep * 0.6, 1.05, deep);
      ctx.fillStyle = 'rgba(176,196,232,0.8)';
      ctx.fillRect(x, y + deep * 0.4 - 0.25, 1.05, 0.25);
    }
  }
  if (sky !== 'clear') {
    const rain = sky === 'rain';
    const count = Math.round(w * (rain ? (storm ? 1.5 : 0.9) : 0.6) * power);
    const slant = wind * (rain ? 0.55 : 1);
    ctx.strokeStyle = 'rgba(165,205,255,0.7)';
    ctx.lineWidth = 0.22;
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    for (let k = 0; k < count; k++) {
      // two unrelated hashes per drop, so nothing lines up into rows
      const seed = hash(k + 1, 0x9e3779b1) % 997;
      const speed = rain ? (storm ? 170 : 120) + (seed % 40) : 11 + (seed % 9);
      const y = (now * speed + seed * 3.7) % h;
      const drift = rain ? y * slant : now * wind * 14 + Math.sin(now * 1.7 + seed) * 2.5;
      const x = (((hash(k + 7, 0x85ebca6b) + drift) % w) + w) % w;
      if (y >= tops[Math.floor(x)]) continue;
      if (rain) {
        ctx.moveTo(x, y);
        ctx.lineTo(x + slant * 2.8, y + 2.8);
      } else ctx.fillRect(x, y, 0.55 + (seed % 3) * 0.2, 0.55 + (seed % 3) * 0.2);
    }
    ctx.stroke();
    // drops breaking on whatever they land on
    if (rain) {
      ctx.fillStyle = 'rgba(200,225,255,0.8)';
      for (let k = 0; k < Math.round(w * 0.22 * power); k++) {
        const beat = Math.floor(tick / 6) + k;
        const x = hash(beat * 31 + k, 0x9e3779b1) % w;
        const y = tops[x];
        if (y >= h) continue;
        ctx.fillRect(x - 0.6, y - 0.8, 0.4, 0.4);
        ctx.fillRect(x + 1, y - 1, 0.4, 0.4);
      }
    }
  }
  const strike = storm ? strikeAt(tick, w) : undefined;
  if (strike && strike.age < 14) {
    const fade = 1 - strike.age / 14;
    ctx.fillStyle = `rgba(225,232,255,${(0.38 * fade).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
    const end = tops[strike.x];
    const path: Array<[number, number]> = [];
    for (let y = 0, n = 0; y < end; y += 7, n++) path.push([strike.x + (y === 0 ? 0 : (hash(strike.seed + n, 0x9e3779b1) % 9) - 4), y]);
    path.push([strike.x, end]);
    for (const [wide, color] of [[2.2, `rgba(150,180,255,${(0.5 * fade).toFixed(2)})`], [0.6, `rgba(255,255,255,${fade.toFixed(2)})`]] as const) {
      ctx.lineWidth = wide;
      ctx.strokeStyle = color;
      ctx.beginPath();
      path.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
  }
  ctx.restore();
}
