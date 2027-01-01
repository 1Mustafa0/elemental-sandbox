import { BodyState, Entity, MAT } from '../types/sandbox';
import { Grid } from './grid';
import { MAT_STATE, STATE_LIQUID, STATE_POWDER, STATE_SOLID, heatQToCelsius } from './materialsTable';
import { isDoorway, isPassablePlant } from './humanLife';

/**
 * Swimming the way a competent swimmer does it: come up for air, keep the head out, look round
 * for the nearest way out, swim to it and haul out. Cold water or tiredness means floating on the
 * back and resting; with no way out they tread water, float and wait to be helped.
 */

/** Deeper than this below the surface and nobody can stand with their head out. */
export const STAND_DEPTH = 7;
/** Highest bank someone can haul themselves onto from the water. */
const HAUL = 8;
/** A helper reaching down from the bank makes a higher one possible. */
const HAUL_HELPED = 14;
/** Slower than walking (0.3), as real swimming is. */
const SWIM_SPEED = 0.17;
const LOOK = 160;
/** Cold water: float quietly until the first gasping passes. */
const COLD_C = 12;
const COLD_SHOCK_TICKS = 150;
const CLIMB_TICKS = 70;

const liquid = (grid: Grid, x: number, y: number): boolean =>
  grid.inBounds(x, y) && MAT_STATE[grid.type[y * grid.width + x]] === STATE_LIQUID;

function hard(grid: Grid, x: number, y: number): boolean {
  if (!grid.inBounds(x, y)) return true;
  const i = y * grid.width + x;
  const st = MAT_STATE[grid.type[i]];
  return (st === STATE_SOLID || st === STATE_POWDER) && !isDoorway(grid, i) && !isPassablePlant(grid.type[i]);
}

/** Top liquid row of the water at (x, around y), or -1. */
export function surfaceAt(grid: Grid, x: number, y: number): number {
  let cy = Math.round(y);
  let found = -1;
  for (let d = 0; d <= 12 && found < 0; d++) {
    if (liquid(grid, x, cy + d)) found = cy + d;
    else if (d && liquid(grid, x, cy - d)) found = cy - d;
  }
  if (found < 0) return -1;
  while (liquid(grid, x, found - 1)) found--;
  return found;
}

/** Cells of water from the surface to the bottom (capped). */
export function depthAt(grid: Grid, x: number, surface: number): number {
  let d = 0;
  while (d < 40 && liquid(grid, x, surface + d)) d++;
  return d;
}

export interface Bank {
  /** First dry column of the bank and the empty row on top of it. */
  x: number;
  top: number;
  side: number;
  far: number;
  /** Where the water ends on that side. */
  edge: number;
}

/** The way out on one side: walk the surface until the bank, then see how high it is. */
export function bankOn(grid: Grid, x: number, surface: number, side: number, reach: number): Bank | null {
  for (let r = 1; r <= LOOK; r++) {
    const cx = x + side * r;
    if (cx < 0 || cx >= grid.width) return null;
    // shallow enough to stand up in: that is a way out too
    const s = surfaceAt(grid, cx, surface);
    if (s >= 0 && Math.abs(s - surface) <= 3) {
      if (depthAt(grid, cx, s) < STAND_DEPTH && hard(grid, cx, s + depthAt(grid, cx, s))) {
        return { x: cx, top: s + depthAt(grid, cx, s) - 1, side, far: r, edge: cx };
      }
      continue;
    }
    let top = surface;
    while (top > 0 && hard(grid, cx, top) && surface - top <= reach) top--;
    if (surface - top > reach) return null;
    while (top < grid.height - 1 && !hard(grid, cx, top + 1)) top++;
    // room to get up there
    for (let h = 0; h < 4; h++) if (hard(grid, cx, top - h)) return null;
    return { x: cx, top, side, far: r, edge: cx - side };
  }
  return null;
}

/** Choose where to get out: carry on the way they were heading if that works, else the nearest. */
function chooseBank(grid: Grid, x: number, surface: number, prefer: number, reach: number): Bank | null {
  const a = bankOn(grid, x, surface, -1, reach);
  const b = bankOn(grid, x, surface, 1, reach);
  if (prefer) {
    const wanted = prefer < 0 ? a : b;
    if (wanted) return wanted;
  }
  if (a && b) return a.far <= b.far ? a : b;
  return a ?? b;
}

type Pose = Array<[number, number, number]>;

/** Points are (forward, up) from the neck. */
function frontCrawl(t: number): Pose {
  const pose: Pose = [[1, 0, 0], [0, 1.6, 0.8], [2, -3.3, -0.5], [11, -3.2, -0.7], [12, -3.4, -0.3]];
  for (let k = 0; k < 2; k++) {
    const kick = Math.sin(t * 0.5 + k * Math.PI) * 0.8;
    pose.push([k ? 9 : 7, -5.7, -0.7 + kick * 0.5], [k ? 10 : 8, -8.1, -0.6 + kick]);
    const turn = t * 0.17 + k * Math.PI;
    const hr = Math.cos(turn) * 3.1;
    const hu = Math.sin(turn) * 2.3;
    pose.push([k ? 5 : 3, hr * 0.5, hu * 0.6 - 0.2], [k ? 6 : 4, hr, hu]);
  }
  return pose;
}

function treading(t: number): Pose {
  const pose: Pose = [[1, 0, 0], [0, 0.2, 1.6], [2, -0.2, -3.35], [11, -0.65, -3.35], [12, 0.25, -3.35]];
  for (let k = 0; k < 2; k++) {
    const side = k ? 1 : -1;
    const beat = Math.sin(t * 0.22 + k * Math.PI);
    pose.push([k ? 9 : 7, side * 1.6 + beat * 0.4, -5.2], [k ? 10 : 8, side * (1.1 + beat * 0.7), -7.1 + Math.cos(t * 0.22 + k * Math.PI) * 0.5]);
    pose.push([k ? 5 : 3, side * 1.8, -0.6], [k ? 6 : 4, side * (3.1 + beat * 0.7), -0.5 + beat * 0.25]);
  }
  return pose;
}

function backFloat(t: number): Pose {
  const bob = Math.sin(t * 0.08) * 0.15;
  return [
    [1, 0, 0], [0, -1.6, 1.2 + bob], [2, 3.3, -0.2 + bob], [11, 3.3, -0.4], [12, 3.3, 0],
    [7, 5.7, -0.1], [8, 8.1, 0.1 + bob], [9, 5.7, -0.5], [10, 8.1, -0.4 - bob],
    [3, 0.2, -0.7], [4, -1, -1.4 + bob], [5, 1.6, -0.2], [6, 3, -0.6 - bob],
  ];
}

/** Elbows on the edge, up onto the stomach, a knee, then stand. */
export function haul(p: number): Pose {
  const lean = p < 0.5 ? p * 2 : (1 - p) * 2;
  const knee = p > 0.45 && p < 0.85 ? 1 : 0;
  return [
    [1, lean * 1.6, 0], [0, lean * 2.4 + 0.2, 1.6 - lean * 0.6], [2, 0, -3.35 + lean * 1.6], [11, -0.45, -3.35 + lean * 1.6], [12, 0.45, -3.35 + lean * 1.6],
    [7, -0.4, -5.8], [8, -0.6, -8.2], [9, 0.4 + knee * 2.2, -5.8 + knee * 2.6], [10, 0.6 + knee * 0.8, -8.2 + knee * 3],
    [3, 1.6, -0.6], [4, 2.6, -2.2 + (p < 0.3 ? 2 : 0)], [5, 1.3, -0.8], [6, 2.2, -2.4 + (p < 0.3 ? 2 : 0)],
  ];
}

export function place(b: BodyState, grid: Grid, x: number, y: number, dir: number, pose: Pose, k: number, throughWalls: boolean): void {
  for (const [n, f, u] of pose) {
    const p = b.pts[n];
    const tx = x + f * dir;
    const ty = y - u;
    let nx = p.x + (tx - p.x) * k;
    let ny = p.y + (ty - p.y) * k;
    if (!throughWalls && hard(grid, Math.round(nx), Math.round(ny))) {
      // tuck the limb in rather than push it into the bank or the bottom
      nx = p.x + (x - p.x) * 0.3;
      ny = p.y + (y - p.y) * 0.3;
    }
    p.px = p.x = nx;
    p.py = p.y = ny;
    p.gt = 0;
  }
  b.groundTimer = 0;
}

export function endSwim(b: BodyState): void {
  b.swim = undefined;
  b.climb = undefined;
  b.cross = undefined;
  b.help = undefined;
}

/**
 * One tick in deep water. Returns false when the person is not swimming, so walking or
 * ragdoll physics takes over.
 */
export function swimStep(ent: Entity, b: BodyState, grid: Grid): boolean {
  const neck = b.pts[1];

  // already on the way out over the edge
  if (b.climb !== undefined && b.swim) {
    const s = b.swim;
    const p = ++b.climb / CLIMB_TICKS;
    const dir = s.side;
    const stand = s.top + 1 - 6; // hips, once on their feet
    const neckUp = stand - 3.35;
    // first straight up, then over the lip
    const y = p < 0.6 ? s.y0 + (neckUp - s.y0) * (p / 0.6) : neckUp;
    const x = p < 0.6 ? s.x : s.x + (s.x1 - s.x) * ((p - 0.6) / 0.4);
    place(b, grid, x, y, dir, haul(Math.min(1, p)), 0.3, true);
    if (p >= 1) {
      b.ax = s.x1;
      b.ay = stand;
      b.rise = 0.2;
      b.peak = undefined;
      endSwim(b);
    }
    return true;
  }

  const x = Math.round(b.swim?.x ?? neck.x);
  const surface = surfaceAt(grid, x, b.swim?.y ?? neck.y);
  const chest = Math.round(neck.y);
  if (!b.swim) {
    // only once the water is over their chest
    if (b.submerged === 0 || surface < 0 || !liquid(grid, Math.round(neck.x), chest)) return false;
    if (depthAt(grid, x, surface) < STAND_DEPTH) return false;
    b.swim = { x: neck.x, y: neck.y, top: 0, side: ent.dir >= 0 ? 1 : -1, x1: 0, y0: 0, t: 0, far: 0 };
    b.act = undefined;
  }
  const s = b.swim;
  if (surface < 0) {
    endSwim(b);
    return false;
  }
  const depth = depthAt(grid, x, surface);
  if (depth < STAND_DEPTH - 1 && hard(grid, x, surface + depth)) {
    // feet on the bottom: walk the rest
    b.ax = s.x;
    b.ay = surface + depth - 6;
    b.rise = 0.15;
    endSwim(b);
    return false;
  }

  s.t++;
  if (b.stamina === undefined) b.stamina = 100;
  const water = heatQToCelsius(grid.heat[surface * grid.width + x]);
  const cold = water < COLD_C;
  const type = grid.type[surface * grid.width + x];
  const harmful = type === MAT.ACID || water > 50;

  const helped = b.helped !== undefined && b.helped > 0;
  if (helped) b.helped!--;
  const bank = chooseBank(grid, x, surface, b.cross ?? 0, helped ? HAUL_HELPED : HAUL);

  // head comes up first and stays out
  const want = surface - 0.8;
  s.y += Math.max(-0.3, Math.min(0.2, want - s.y));
  const up = s.y - surface < 1.5;

  // rest when spent; float out the cold shock
  if (b.stamina < 20) b.resting = true;
  else if (b.stamina > 55) b.resting = false;
  const shock = cold && s.t < COLD_SHOCK_TICKS && !harmful;

  let pose: Pose;
  let dir = s.side;
  if (!up) {
    pose = treading(s.t * 2); // kicking for the surface
  } else if (shock || (b.resting && !harmful)) {
    pose = backFloat(s.t);
    b.stamina = Math.min(100, b.stamina + 0.06);
  } else if (bank) {
    dir = s.side = bank.side;
    s.far = bank.far;
    const gap = Math.abs(bank.edge - s.x);
    if (gap <= 2.2) {
      s.top = bank.top;
      s.x1 = bank.x + bank.side * 2;
      s.y0 = s.y;
      b.climb = 0;
      return true;
    }
    s.x += bank.side * SWIM_SPEED * (b.health < 35 ? 0.55 : 1) * (harmful ? 1.3 : 1);
    pose = frontCrawl(s.t);
    b.stamina = Math.max(0, b.stamina - (cold ? 0.09 : 0.04));
    b.help = b.stamina < 30 || b.health < 40;
  } else {
    // no way out: stay up, save strength, call for help
    b.help = true;
    const floating = s.t % 900 > 300;
    pose = floating ? backFloat(s.t) : treading(s.t);
    b.stamina = Math.max(0, Math.min(100, b.stamina + (floating ? 0.015 : -0.03)));
  }
  // the body hangs in the water: only the head and the tops of the shoulders show
  place(b, grid, s.x, s.y + (up ? 0.9 : 0), dir, pose, 0.3, false);
  ent.dir = dir;
  return true;
}
