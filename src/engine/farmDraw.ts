import type { Grid } from './grid';
import type { Store } from './humanTown';
import { has } from './techTree';
import { MAT } from '../types/sandbox';
import { PART, PART_MIN } from './plantShape';
import { MILL_WIDE, millDone } from './humanFarm';

type Ctx = CanvasRenderingContext2D;

const line = (c: Ctx, color: string, width: number, x1: number, y1: number, x2: number, y2: number) => {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
};
const oval = (c: Ctx, color: string, x: number, y: number, rx: number, ry: number, turn = 0) => {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  c.fill();
};
const shape = (c: Ctx, color: string, points: number[]) => {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let k = 2; k < points.length; k += 2) c.lineTo(points[k], points[k + 1]);
  c.closePath();
  c.fill();
};

/** Flat solid ground with nothing standing on it, so a prop can sit there. */
function free(grid: Grid, x0: number, x1: number, floor: number): boolean {
  if (x0 < 0 || x1 >= grid.width || floor >= grid.height || floor < 8) return false;
  for (let x = x0; x <= x1; x++) {
    if (grid.type[floor * grid.width + x] === MAT.EMPTY) return false;
    for (let h = 1; h <= 4; h++) if (grid.type[(floor - h) * grid.width + x] !== MAT.EMPTY) return false;
  }
  return true;
}

/** One ear of ripe wheat: two rows of grains and their whiskers, leaning a little. */
function ear(c: Ctx, x: number, y: number, lean: number): void {
  for (let k = 0; k < 4; k++) {
    const gy = y - k * 0.55;
    const gx = x + lean * k * 0.16;
    for (const s of [-1, 1]) {
      line(c, 'rgba(255,226,140,0.85)', 0.09, gx + s * 0.2, gy, gx + s * 0.75 + lean * 0.3, gy - 1.1);
      oval(c, k % 2 ? '#f2b93b' : '#ffd25e', gx + s * 0.24, gy - 0.1, 0.25, 0.42, s * 0.5);
    }
  }
  oval(c, '#ffe08a', x + lean * 0.65, y - 2.25, 0.22, 0.45);
}

/** A tuft of three stalks standing on \`foot\`, \`tall\` cells high. */
function tuft(c: Ctx, x: number, foot: number, tall: number, ripe: boolean, sway: number): void {
  if (tall < 2) {
    for (const s of [-1, 1]) line(c, '#86c94a', 0.35, x, foot, x + s * 0.8 + sway, foot - 1.4);
    return;
  }
  const stem = ripe ? '#d6ab45' : '#77b344';
  const leaf = ripe ? '#b99a3c' : '#93cc52';
  for (const s of [-1, 1, 0]) {
    const top = foot - tall - (s === 0 ? 0.4 : -0.5);
    const tx = x + s * 0.95 + sway * (tall / 4);
    c.strokeStyle = stem;
    c.lineWidth = 0.28;
    c.beginPath();
    c.moveTo(x + s * 0.3, foot);
    c.quadraticCurveTo(x + s * 0.35, foot - tall * 0.55, tx, top);
    c.stroke();
    if (ripe) ear(c, tx, top + 0.2, s * 0.8 + sway);
    else oval(c, '#a6d65c', tx, top, 0.25, 0.6, s * 0.4);
  }
  for (const s of [-1, 1]) {
    c.strokeStyle = leaf;
    c.lineWidth = 0.3;
    c.beginPath();
    c.moveTo(x, foot - tall * 0.3);
    c.quadraticCurveTo(x + s * 1.1, foot - tall * 0.62, x + s * 1.75 + sway, foot - tall * 0.34);
    c.stroke();
  }
}

/** Every growing wheat plant, drawn over its cells (the renderer leaves those unpainted). */
export function drawWheat(c: Ctx, grid: Grid, tick: number, sx: number, sy: number): void {
  const { width: w, height: h, type, seed } = grid;
  const stem = (i: number) => type[i] === MAT.WHEAT && (seed[i] === PART.STEM || seed[i] === PART.CENTER);
  c.save();
  c.scale(sx, sy);
  c.lineCap = 'round';
  for (let i = 0; i < w * h; i++) {
    if (type[i] !== MAT.WHEAT || seed[i] < PART_MIN) continue;
    const x = i % w;
    const y = (i - x) / w;
    if (!stem(i)) {
      // a leaf or whisker whose stalk is gone lies about as straw
      const held = (x > 0 && stem(i - 1)) || (x < w - 1 && stem(i + 1)) || (y < h - 1 && type[i + w] === MAT.WHEAT);
      if (!held) line(c, '#d6ab45', 0.3, x, y + 0.8, x + 1, y + 0.5);
      continue;
    }
    if (y < h - 1 && stem(i + w)) continue;
    let tall = 1;
    let ripe = seed[i] === PART.CENTER;
    while (y - tall >= 0 && stem(i - tall * w)) {
      if (seed[i - tall * w] === PART.CENTER) ripe = true;
      tall++;
    }
    tuft(c, x + 0.5, y + 1, tall, ripe, Math.sin(tick * 0.035 + x * 0.6) * 0.3);
  }
  c.restore();
}

function scarecrow(c: Ctx, x: number, floor: number, sway: number): void {
  line(c, '#6d4a2c', 0.5, x, floor, x, floor - 9);
  line(c, '#6d4a2c', 0.4, x - 3, floor - 7.4, x + 3, floor - 7.4);
  shape(c, '#b9473d', [x - 2.6, floor - 7.9, x + 2.6, floor - 7.9, x + 2.5, floor - 6.8, x + 1.2, floor - 6.7, x + 1.4 + sway, floor - 4.2, x - 1.4 + sway, floor - 4.2, x - 1.2, floor - 6.7, x - 2.5, floor - 6.8]);
  for (const s of [-1, 1]) for (const k of [-0.3, 0.3]) line(c, '#e8c35a', 0.18, x + s * 2.6, floor - 7.4, x + s * 3.5, floor - 7.4 + k + 0.3);
  oval(c, '#e3cfa0', x, floor - 9, 1.05, 1.1);
  oval(c, '#3a2a1c', x - 0.4, floor - 9.1, 0.16, 0.16);
  oval(c, '#3a2a1c', x + 0.4, floor - 9.1, 0.16, 0.16);
  oval(c, '#c99a3f', x, floor - 9.9, 2, 0.35);
  shape(c, '#d9ac4c', [x - 1.1, floor - 9.9, x - 0.7, floor - 11.2, x + 0.7, floor - 11.2, x + 1.1, floor - 9.9]);
}

/** Cut wheat stood up in a tied bundle. */
function stook(c: Ctx, x: number, floor: number): void {
  for (let k = -3; k <= 3; k++) {
    line(c, k % 2 ? '#d6ab45' : '#e8c35a', 0.42, x + k * 0.55, floor, x + k * 0.12, floor - 2.6);
    line(c, k % 2 ? '#e8c35a' : '#d6ab45', 0.42, x + k * 0.12, floor - 2.6, x + k * 0.5, floor - 4.3 + Math.abs(k) * 0.2);
    oval(c, '#ffd25e', x + k * 0.52, floor - 4.5 + Math.abs(k) * 0.2, 0.28, 0.55, k * 0.15);
  }
  line(c, '#8b5a2b', 0.55, x - 0.7, floor - 2.5, x + 0.7, floor - 2.5);
}

function plough(c: Ctx, x: number, floor: number, iron: boolean): void {
  const wood = '#8a5e30';
  oval(c, wood, x + 4.4, floor - 1, 1, 1);
  oval(c, '#c9975a', x + 4.4, floor - 1, 0.35, 0.35);
  line(c, wood, 0.55, x + 4.4, floor - 1.6, x + 0.8, floor - 2.6);
  line(c, wood, 0.45, x + 1.4, floor - 2.4, x - 0.4, floor - 4.2);
  shape(c, iron ? '#aeb6c4' : '#6d4a2c', [x + 0.6, floor - 2.6, x + 2.6, floor, x + 0.2, floor - 0.2]);
}

function tractor(c: Ctx, x: number, floor: number): void {
  shape(c, '#c8423a', [x + 2, floor - 2, x + 2, floor - 4.6, x + 8.2, floor - 4.2, x + 8.6, floor - 2]);
  line(c, '#3b3f4a', 0.45, x + 6.4, floor - 4.4, x + 6.4, floor - 6.8);
  line(c, '#3b3f4a', 0.3, x + 1, floor - 4.4, x + 1, floor - 8);
  line(c, '#3b3f4a', 0.3, x + 3.6, floor - 4.4, x + 3.6, floor - 8);
  line(c, '#c8423a', 0.7, x + 0.4, floor - 8.1, x + 4.2, floor - 8.1);
  for (const [wx, r] of [[x + 2, 2.3], [x + 7.6, 1.4]] as const) {
    oval(c, '#23252d', wx, floor - r, r, r);
    oval(c, '#f2c14e', wx, floor - r, r * 0.45, r * 0.45);
  }
}

/** The field: tilled rows, a fence and scarecrow behind the crop, and the harvest beside it. */
export function drawFarm(c: Ctx, grid: Grid, store: Store, tick: number, sx: number, sy: number): void {
  const f = store.field;
  if (!f || !has(store, 'farming')) return;
  const { x: left, floor, wide } = f;
  c.save();
  c.scale(sx, sy);
  c.lineCap = 'round';
  // post and rail fence along the back
  const posts = Math.max(2, Math.round((wide + 2) / 5.5));
  for (const rail of [3.4, 1.8]) line(c, 'rgba(150,108,66,0.85)', 0.35, left - 1, floor - rail, left + wide + 1, floor - rail);
  for (let k = 0; k <= posts; k++) {
    const x = left - 1 + ((wide + 2) * k) / posts;
    line(c, '#8a5e30', 0.55, x, floor, x, floor - 4.2);
    oval(c, '#b98a52', x, floor - 4.3, 0.42, 0.3);
  }
  if (has(store, 'irrigation')) {
    // the channel that brings water along the foot of the field
    c.fillStyle = '#7d838f';
    c.fillRect(left - 1, floor + 1, wide + 2, 1.5);
    c.fillStyle = '#4f8fd8';
    c.fillRect(left - 0.6, floor + 1.3, wide + 1.2, 0.8);
    for (let k = 0; k < wide; k += 5) line(c, 'rgba(220,240,255,0.8)', 0.25, left + ((k + tick / 14) % wide), floor + 1.6, left + ((k + tick / 14) % wide) + 1.4, floor + 1.6);
  }
  scarecrow(c, left + wide * 0.62, floor, Math.sin(tick * 0.03) * 0.25);
  // tilled rows: a mound where each tuft stands, a shaded furrow between
  c.fillStyle = 'rgba(52,30,14,0.55)';
  c.fillRect(left, floor, wide, 0.9);
  for (let x = left + 1; x < left + wide; x += 3) {
    c.fillStyle = '#7d5230';
    c.beginPath();
    c.ellipse(x + 0.5, floor + 0.25, 1.25, 0.75, 0, Math.PI, Math.PI * 2);
    c.fill();
    line(c, 'rgba(226,180,120,0.55)', 0.18, x - 0.1, floor - 0.35, x + 1.1, floor - 0.35);
  }
  // grain in hand stands in stooks beside the field
  const past = left + wide;
  const stooks = Math.min(3, Math.floor(store.grain / 8));
  for (let k = 0; k < stooks; k++) {
    if (free(grid, past + 2 + k * 4, past + 5 + k * 4, floor)) stook(c, past + 4 + k * 4, floor);
  }
  // the best tool the village knows waits at the end of the row
  const park = past + 15;
  if (has(store, 'tractor')) {
    if (free(grid, park, park + 9, floor)) tractor(c, park, floor);
  } else if (has(store, 'plough') || has(store, 'ironplough')) {
    if (free(grid, park, park + 5, floor)) plough(c, park, floor, has(store, 'ironplough'));
  }
  const m = store.mill;
  if (m && millDone(store)) {
    for (let k = 0; k < Math.min(3, Math.ceil(store.food / 7)); k++) {
      const x = m.x + MILL_WIDE + 0.2 + k * 0.9;
      oval(c, '#d8c8a0', x, m.floor - 1.1, 1, 1);
      c.fillStyle = '#8b6a45';
      c.fillRect(x - 0.4, m.floor - 2.4, 0.8, 0.45);
    }
  }
  c.restore();
}
