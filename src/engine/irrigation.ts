/**
 * Irrigation the old way: a ditch from the nearest water to the field, a shaduf (later a water
 * wheel) to lift it, and watering in the cool of the morning and late afternoon. Between turns
 * the sun dries the earth, and only wet earth grows anything.
 */
import { MAT } from '../types/sandbox';
import { MAT_STATE, STATE_LIQUID } from './materialsTable';
import type { Grid } from './grid';
import { CYCLE, dayLength } from './dayTicks';
import { storeOf, type Store } from './humanTown';
import { has } from './techTree';

/** How far a ditch is dug. */
const REACH = 220;
/** Length of one watering. */
const TURN = 1200;

const idAt = (grid: Grid, x: number, y: number): number => (grid.inBounds(x, y) ? grid.type[y * grid.width + x] : MAT.WALL);
const open = (id: number): boolean => id === MAT.EMPTY || id === MAT.SMOKE || id === MAT.STEAM;

/** The row of the ground in column x, near the height of `floor`, or -1. */
export function surface(grid: Grid, x: number, floor: number): number {
  for (let y = Math.max(1, floor - 8); y <= Math.min(grid.height - 1, floor + 8); y++) {
    const id = idAt(grid, x, y);
    if (id === MAT.SOIL || id === MAT.WET_SOIL || id === MAT.STONE || id === MAT.SAND || id === MAT.GRAVEL) return y;
  }
  return -1;
}

/** The topmost water in column x that a lift could reach, or -1. */
export function waterRow(grid: Grid, x: number, floor: number): number {
  for (let y = Math.max(0, floor - 6); y <= Math.min(grid.height - 1, floor + 20); y++) {
    const id = idAt(grid, x, y);
    if (id === MAT.WATER) return y;
    if (!open(id) && MAT_STATE[id] !== STATE_LIQUID && y > floor + 1) return -1;
  }
  return -1;
}

/** The column water is lifted from: the nearest one with no great rise or drop in between. */
export function findSource(grid: Grid, field: { x: number; floor: number; wide: number }): number {
  let best = -1;
  let far = REACH;
  for (const side of [-1, 1]) {
    const start = side < 0 ? field.x - 1 : field.x + field.wide;
    let level = field.floor;
    for (let k = 0; k < far; k++) {
      const x = start + side * k;
      if (x < 0 || x >= grid.width) break;
      if (waterRow(grid, x, level) >= 0) {
        best = x;
        far = k;
        break;
      }
      const y = surface(grid, x, level);
      if (y < 0 || Math.abs(y - level) > 4) break;
      level = y;
    }
  }
  return best;
}

/** Whether the ditch is being filled just now: early in the day and again late in the afternoon. */
export function watering(tick: number): number {
  const t = tick % CYCLE;
  const late = Math.round(dayLength(tick) * 0.68);
  if (t >= 300 && t < 300 + TURN) return (t - 300) / TURN;
  if (t >= late && t < late + TURN) return (t - late) / TURN;
  return -1;
}

/** Called every ten ticks. */
export function irrigationStep(grid: Grid, tick: number, raining: boolean): void {
  const store = storeOf(grid);
  const f = store.field;
  if (!f || !has(store, 'irrigation')) return;
  if (store.canal === undefined || tick % 600 === 0) store.canal = findSource(grid, f);
  const from = store.canal;
  const turn = watering(tick);
  // nothing to draw on and no pipe: the field is watered by hand, as before
  if (from < 0 && !(has(store, 'pump') && (store.pump ?? -1) >= 0)) return;
  const wet = (x: number) => {
    if (idAt(grid, x, f.floor) !== MAT.SOIL) return;
    grid.type[f.floor * grid.width + x] = MAT.WET_SOIL;
    grid.wakeCell(x, f.floor);
    // whatever is growing there takes up again
    for (let h = 1; h <= 8; h++) grid.wakeCell(x, f.floor - h);
  };
  if (turn >= 0) {
    // the water creeps along the field from the end nearest its source
    const along = Math.min(f.wide, Math.ceil((turn / 0.8) * f.wide));
    for (let k = 0; k < along; k++) wet(from < f.x ? f.x + k : f.x + f.wide - 1 - k);
    return;
  }
  // the sun draws the damp back out, fastest in summer
  const summer = Math.floor(tick / CYCLE) % 4 === 1;
  if (raining || tick % CYCLE >= dayLength(tick) || tick % (summer ? 40 : 80) !== 0) return;
  const x = f.x + (((tick / 10) * 7) % f.wide);
  if (idAt(grid, x, f.floor) === MAT.WET_SOIL) {
    grid.type[f.floor * grid.width + x] = MAT.SOIL;
    grid.wakeCell(x, f.floor);
  }
}

type Ctx = CanvasRenderingContext2D;

const stroke = (c: Ctx, colour: string, wide: number, ...p: number[]): void => {
  c.strokeStyle = colour;
  c.lineWidth = wide;
  c.beginPath();
  c.moveTo(p[0], p[1]);
  for (let k = 2; k < p.length; k += 2) c.lineTo(p[k], p[k + 1]);
  c.stroke();
};

export function drawIrrigation(c: Ctx, grid: Grid, store: Store, tick: number, sx: number, sy: number): void {
  const f = store.field;
  const from = store.canal;
  if (!f || from === undefined || from < 0 || !has(store, 'irrigation')) return;
  const flowing = watering(tick) >= 0;
  const left = from < f.x;
  const end = left ? f.x + f.wide : f.x;
  const path: number[] = [];
  let level = f.floor;
  // walk back from the field to the water, following the ground
  for (let x = end; left ? x > from : x < from; x += left ? -1 : 1) {
    const inField = x >= f.x && x < f.x + f.wide;
    const y = inField ? f.floor : surface(grid, x, level);
    if (y >= 0) level = y;
    path.push(x + 0.5, level + 1.5);
  }
  if (path.length < 4) return;
  c.save();
  c.scale(sx, sy);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  stroke(c, '#6b4a2e', 2.2, ...path);
  stroke(c, flowing ? '#4f8fd8' : '#3d2a1a', 1.1, ...path);
  if (flowing) {
    // glints travel from the water towards the field
    const n = path.length / 2;
    for (let k = 0; k < n; k += 7) {
      const at = n - 1 - ((k + Math.floor(tick / 6)) % n);
      stroke(c, 'rgba(225,242,255,0.9)', 0.35, path[at * 2], path[at * 2 + 1], path[at * 2] + 0.8, path[at * 2 + 1]);
    }
  }
  // the lift, standing at the water's edge
  const bank = from + (left ? 4 : -3);
  const ground = surface(grid, bank, f.floor);
  const water = waterRow(grid, from, f.floor);
  if (ground >= 0 && water >= 0) {
    const toWater = left ? -1 : 1;
    if (has(store, 'waterwheel')) {
      const cx = bank;
      const cy = ground - 4;
      const spin = flowing ? tick / 30 : 0;
      for (let k = 0; k < 8; k++) {
        const a = spin + (k * Math.PI) / 4;
        stroke(c, '#8a5e30', 0.5, cx, cy, cx + Math.cos(a) * 4.5, cy + Math.sin(a) * 4.5);
        c.fillStyle = '#b86b45';
        c.fillRect(cx + Math.cos(a) * 4.5 - 0.7, cy + Math.sin(a) * 4.5 - 0.7, 1.4, 1.4);
      }
      c.beginPath();
      c.arc(cx, cy, 4.5, 0, Math.PI * 2);
      c.stroke();
    } else {
      // a shaduf: a beam on a post, a stone at one end and a bucket on a cord at the other
      const dip = flowing ? (Math.sin(tick / 28) + 1) / 2 : 0.15;
      const px = bank;
      const py = ground - 9;
      const tip = { x: px + toWater * 7, y: py - 3 + dip * 7 };
      const tail = { x: px - toWater * 4, y: py + 1.5 - dip * 3.5 };
      stroke(c, '#6b4a2e', 0.9, px - 1.5, ground, px, py, px + 1.5, ground);
      stroke(c, '#8a5e30', 0.7, tail.x, tail.y, tip.x, tip.y);
      c.fillStyle = '#7d838f';
      c.beginPath();
      c.arc(tail.x, tail.y + 0.6, 1.3, 0, Math.PI * 2);
      c.fill();
      const low = Math.min(water + 0.5, tip.y + 3 + dip * 8);
      stroke(c, '#c99b5c', 0.25, tip.x, tip.y, tip.x, low);
      c.fillStyle = '#b86b45';
      c.fillRect(tip.x - 0.9, low, 1.8, 1.8);
    }
  }
  c.restore();
}
