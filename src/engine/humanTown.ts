import { isPassablePlant } from './humanLife';
import { BodyState, Entity, MAT } from '../types/sandbox';
import { PART } from './plantShape';
import type { Grid } from './grid';
import type { XorShift32 } from './rng';

/** What the village shares: the time of day, its store, people's trades and the bridges they lay. */

// ---- day and night ----

export const DAY_TICKS = 10800;
export const NIGHT_TICKS = 3600;
const DUSK = 600;

/** 0 in daylight, rising to 1 in the dead of night. */
export function darkness(tick: number): number {
  const t = tick % (DAY_TICKS + NIGHT_TICKS);
  if (t < DUSK && tick > DUSK) return 1 - t / DUSK;
  if (t < DAY_TICKS - DUSK) return 0;
  if (t < DAY_TICKS) return (t - (DAY_TICKS - DUSK)) / DUSK;
  return 1;
}
export const isNight = (tick: number): boolean => tick % (DAY_TICKS + NIGHT_TICKS) >= DAY_TICKS;

// ---- the village store ----

export interface Store {
  wood: number;
  stone: number;
  food: number;
  /** Where to go to use it (under the pavilion), or -1 until there is one. */
  x: number;
  floor: number;
  /** Wheat cut and waiting for the mill; `food` is also the bread it makes. */
  grain: number;
  field?: { x: number; floor: number; wide: number };
  mill?: { x: number; floor: number; rows: number };
  need: TownNeed;
  chief?: number;
  /** The village clock, as of its last half second. */
  now?: number;
  graves?: Array<{ x: number; floor: number; name: string; id: number }>;
  log?: Array<{ day: number; text: string }>;
  /** Finished houses left empty by a couple who moved in together. */
  vacant?: Array<{ x: number; floor: number }>;
  ideas?: number;
  /** Raw materials laid by for learning, and the steps of the tree already learned. */
  mats?: Partial<Record<string, number>>;
  tech?: string[];
  /** The village fire; `lit` counts down the ticks left on it. */
  hearth?: { x: number; floor: number; lit: number };
  marks?: { gentle?: boolean; field?: boolean; mill?: boolean; fire?: boolean; season?: string };
}
export type TownNeed = 'none' | 'water' | 'food' | 'shelter' | 'mill';
export const emptyStore = (): Store => ({ wood: 0, stone: 0, food: 0, x: -1, floor: -1, grain: 0, field: undefined, mill: undefined, need: 'none', chief: undefined, log: [], vacant: [], ideas: 0, marks: {}, mats: {}, tech: [] });
export const STORE_LIMIT = { wood: 40, stone: 40, food: 20 };
const stores = new WeakMap<Grid, Store>();
export function storeOf(grid: Grid): Store {
  let s = stores.get(grid);
  if (!s) stores.set(grid, (s = emptyStore()));
  return s;
}

// ---- trades ----

export type Job = 'builder' | 'farmer' | 'firefighter' | 'gatherer';
export const JOBS: Job[] = ['builder', 'farmer', 'firefighter', 'gatherer'];

/** Each grown person without a trade takes the one the village is shortest of. */
export function assignJobs(people: Entity[]): void {
  for (const e of people) {
    const b = e.body!;
    if (b.job || b.size !== undefined) continue;
    const count = (j: Job) => people.filter((o) => o.body!.job === j && o.body!.size === undefined).length;
    b.job = JOBS.reduce((a, j) => (count(j) < count(a) ? j : a));
  }
  // a trade nobody grown follows is taken up by the youngest of a crowded one
  const grown = people.filter((e) => e.body!.size === undefined);
  const empty = JOBS.find((j) => !grown.some((e) => e.body!.job === j));
  if (!empty) return;
  for (let k = grown.length - 1; k >= 0; k--) {
    const b = grown[k].body!;
    if (grown.filter((e) => e.body!.job === b.job).length < 2) continue;
    b.job = empty;
    return;
  }
}

// ---- bridges ----

/** Shallower than this can be waded or stepped into. */
const GAP_DEPTH = 7;
const MAX_SPAN = 40;
const firm = (grid: Grid, x: number, y: number): boolean => {
  const id = grid.type[y * grid.width + x];
  return id !== MAT.EMPTY && id !== MAT.WATER && id !== MAT.SALT_WATER && id !== MAT.FIRE && id !== MAT.STEAM && id !== MAT.SMOKE && !isPassablePlant(id); // nothing to stand on
};

/** A deep gap just ahead with a far side within reach: its first and last open columns. */
export function findGap(grid: Grid, x: number, floor: number, dir: number): { from: number; to: number } | null {
  if (floor < 1 || floor + GAP_DEPTH >= grid.height) return null;
  let from = -1;
  for (let k = 1; k <= 6; k++) {
    const cx = x + dir * k;
    if (cx < 0 || cx >= grid.width) return null;
    if (!firm(grid, cx, floor)) {
      from = cx;
      break;
    }
  }
  if (from < 0) return null;
  let deep = false;
  for (let k = 0; k <= MAX_SPAN; k++) {
    const cx = from + dir * k;
    if (cx < 0 || cx >= grid.width) return null;
    if (firm(grid, cx, floor)) return deep && k >= 3 ? { from, to: cx - dir } : null;
    let open = true;
    for (let d = 1; d <= GAP_DEPTH && open; d++) open = !firm(grid, cx, floor + d);
    deep ||= open;
  }
  return null;
}

/**
 * The column of a planned bridge to plank next, working from whichever end is nearer the builder,
 * or -1 when it is complete.
 */
export function nextPlank(grid: Grid, b: BodyState, px: number): number {
  const g = b.gap;
  if (!g) return -1;
  const near = Math.abs(px - g.from) <= Math.abs(px - g.to) ? g.from : g.to;
  const step = near === Math.min(g.from, g.to) ? 1 : -1;
  for (let k = 0; k <= Math.abs(g.to - g.from); k++) {
    const x = near + step * k;
    if (!firm(grid, x, g.y)) return x;
  }
  return -1;
}

export function layPlank(grid: Grid, x: number, y: number, rng: XorShift32): void {
  grid.setCell(x, y, MAT.WOOD, rng);
  // marked as a plank: underfoot like any timber, but never taken for loose wood
  grid.seed[y * grid.width + x] = PART.PLANK;
  grid.wakeCell(x, y);
}
