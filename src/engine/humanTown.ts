import { CYCLE, DAY_TICKS, NIGHT_TICKS, dayLength } from './dayTicks';
import { isPassablePlant } from './humanLife';
import { BodyState, Entity, MAT } from '../types/sandbox';
import { PART } from './plantShape';
import type { Grid } from './grid';
import type { XorShift32 } from './rng';

/** What the village shares: the time of day, its store, people's trades and the bridges they lay. */

// ---- day and night ----

export { DAY_TICKS, NIGHT_TICKS };
const DUSK = 900;

/** 0 in daylight, rising to 1 in the dead of night. */
export function darkness(tick: number): number {
  const t = tick % CYCLE;
  const day = dayLength(tick);
  if (t < DUSK && tick > DUSK) return 1 - t / DUSK;
  if (t < day - DUSK) return 0;
  if (t < day) return (t - (day - DUSK)) / DUSK;
  return 1;
}
export const isNight = (tick: number): boolean => tick % CYCLE >= dayLength(tick);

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
  /** The paved street through the settlement. */
  /** Timber from felled trees, lying cut and waiting to be used. */
  logs?: number;
  /** Felled trees that will grow back: cells still to grow as [index, seed], lowest first. */
  /** Where the cut timber lies. */
  logAt?: number;
  stumps?: Array<{ x: number; wait: number; cells: Array<[number, number]> }>;
  /** Public buildings that have gone up or are going up. */
  works?: import('./humanWorks').Work[];
  road?: { x0: number; x1: number; floor: number; laid?: number };
  /** The gallery in the mountain, where ore is searched for. */
  mine?: { x0: number; x1: number; floor: number };
  /** the player has shaped this land by hand */
  drawn?: boolean;
  /** galleries driven into drawn rock */
  bores?: import('./settle').Bore[];
  /** the row the village ground is being levelled to, or -1 before anyone has settled on one */
  grade?: number;
  /** column spans of the drawn ponds, which levelling leaves alone */
  ponds?: Array<[number, number]>;
  mill?: { x: number; floor: number; rows: number };
  need: TownNeed;
  chief?: number;
  /** The village clock, as of its last half second. */
  now?: number;
  /** when each picked patch of trees bears again */
  picked?: Record<number, number>;
  /** everyone grown has a house */
  roofed?: boolean;
  /** the first days' tent has been struck for good */
  tentDown?: boolean;
  graves?: Array<{ x: number; floor: number; name: string; id: number }>;
  log?: Array<{ day: number; text: string }>;
  /** Finished houses left empty by a couple who moved in together. */
  vacant?: Array<{ x: number; floor: number }>;
  /** The age each house is finished in, by its left post, and how far a renovation has got. */
  look?: Record<number, number>;
  /** A new age being celebrated: which, and until which tick. */
  feast?: { age: string; until: number };
  /** When the next traveller may turn up to settle. */
  newcomerAt?: number;
  /** What the train is carrying. */
  wagons?: Partial<Record<string, number>>;
  reno?: Record<number, number>;
  /** What the chief's counsel has asked for, beyond the village's own rules. */
  orders?: import('./humanChief').Order[];
  /** The book of resources: recent movements, and everything ever brought in and used up. */
  book?: import('./techTree').Entry[];
  gathered?: Partial<Record<string, number>>;
  spent?: Partial<Record<string, number>>;
  /** Ore brought up and waiting at the mine mouth for a porter. */
  pile?: Partial<Record<string, number>>;
  /** The mine carts, and how far along the building of them is (1: built). */
  carts?: import('./mineCart').MineCart[];
  rig?: number;
  /** Rails laid from each mouth: -1 the village mine, else the gallery. */
  rails?: Record<number, number>;
  /** The ground set apart for the dead. */
  cemetery?: { x: number; floor: number; wide: number };
  /** Ground set apart for growing timber, and the beat of its growth. */
  grove?: import('./forestry').Grove;
  groveBeat?: number;
  herdBeat?: number;
  /** the column the field's ditch draws from, or -1 where there is no water */
  canal?: number;
  /** Column the electric pump draws from. */
  pump?: number;
  /** Column where termites were last seen at a house. */
  pest?: number;
  /** Salt, ash and oil laid by. */
  stock?: Partial<Record<'salt' | 'ash' | 'oil', number>>;
  /** The vein being worked under a finished incline, and how many have been opened. */
  vein?: import('./humanDig').Vein;
  veins?: number;
  /** Water kept in each house, by its left post: mornings' worth. */
  jars?: Record<number, number>;
  /** Where buildings fell: the wreckage still lying there, cell by cell. */
  ruins?: Array<{ x0: number; x1: number; floor: number; cells: number[] }>;
  ideas?: number;
  /** Raw materials laid by for learning, and the steps of the tree already learned. */
  mats?: Partial<Record<string, number>>;
  tech?: string[];
  /** The village fire; `lit` counts down the ticks left on it. */
  hearth?: { x: number; floor: number; lit: number };
  marks?: { gentle?: boolean; field?: boolean; mill?: boolean; fire?: boolean; season?: string };
}
export type TownNeed = 'none' | 'water' | 'food' | 'shelter' | 'mill';
export const emptyStore = (): Store => ({ drawn: false, bores: [], grade: -1, ponds: undefined, picked: {}, carts: [], rig: 0, rails: {}, cemetery: undefined, jars: {}, vein: undefined, veins: 0, grove: undefined, groveBeat: 0, herdBeat: 0, canal: undefined, pump: undefined, pest: undefined, stock: {}, roofed: false, tentDown: false, wood: 0, logs: 0, stumps: [], works: [], stone: 0, food: 0, x: -1, floor: -1, grain: 0, field: undefined, mill: undefined, need: 'none', chief: undefined, log: [], vacant: [], ideas: 0, marks: {}, mats: {}, tech: [] });
export const STORE_LIMIT = { wood: 40, stone: 40, food: 20 };
const stores = new WeakMap<Grid, Store>();
export function storeOf(grid: Grid): Store {
  let s = stores.get(grid);
  if (!s) stores.set(grid, (s = emptyStore()));
  return s;
}
/** A new world starts with a new village: nothing from the last one carries over. */
export function resetStore(grid: Grid): void {
  const s = storeOf(grid);
  for (const key of Object.keys(s) as Array<keyof Store>) delete s[key];
  Object.assign(s, emptyStore());
}

/** Village steps before a stump shoots again (about ten minutes), and cells grown per step. */
export const REGROW_WAIT = 1200;
const REGROW_PER_STEP = 4;

/** Felled trees come back from the stump, from the ground up, unless something was built there. */
export function regrow(grid: Grid, rng: XorShift32): void {
  const store = storeOf(grid);
  if (!store.stumps?.length) return;
  store.stumps = store.stumps.filter((s) => {
    if (s.wait > 0) return s.wait-- > 0;
    const w = grid.width;
    for (const [i, seed] of s.cells.splice(0, REGROW_PER_STEP)) {
      if (grid.type[i] !== MAT.EMPTY) continue;
      grid.setCell(i % w, (i / w) | 0, MAT.TREE, rng);
      grid.seed[i] = seed;
      grid.wakeCell(i % w, (i / w) | 0);
    }
    return s.cells.length > 0;
  });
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
    if (b.pinned || grown.filter((e) => e.body!.job === b.job).length < 2) continue;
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
