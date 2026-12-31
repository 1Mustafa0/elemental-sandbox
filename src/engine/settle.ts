/**
 * Work only done on land the player shaped by hand: levelling the village ground (bumps cut,
 * pits filled, puddles drained) and driving walkable galleries into rock after the ore in it.
 */
import { MAT, type BodyState } from '../types/sandbox';
import type { Grid } from './grid';
import type { XorShift32 } from './rng';
import type { Store } from './humanTown';
import { MAT_STATE, STATE_LIQUID, STATE_POWDER, STATE_SOLID } from './materialsTable';
import { isWild } from './frontier';
import { SEAM, type Raw } from './techTree';

export const isSettled = (store: Store): boolean => !!store.drawn && isWild(store);

/** Headroom of a gallery. */
export const BORE_HIGH = 15;
/** How high above the gallery floor ore is still got down. */
const STOPE = 30;
/** How far up a raise, or down a winze, ore is still gone after from a gallery. */
const RAISE = 120;
const WINZE = 40;
/** How far the gallery floor may climb above, or sink below, the ground at its mouth. */
const RISE = 40;
const SINK = 24;
/** Only so that drawing and searching stay quick on a phone. */
const MOST_GALLERIES = 16;

export interface Bore {
  /** first column inside the rock */
  x: number;
  dir: 1 | -1;
  /** the ground at the mouth */
  base: number;
  /** floor row of every column cut so far */
  floors: number[];
  /** it has come out the far side of the rock, or met water */
  done?: boolean;
}

const ORE_OF = new Map<number, Raw>((Object.entries(SEAM) as Array<[Raw, number]>).map(([raw, id]) => [id, raw]));
const ROCK = new Set<number>([MAT.STONE, ...(Object.values(SEAM) as number[])]);
const CLEARABLE = new Set<number>([MAT.EMPTY, MAT.GRASS, MAT.SEED, MAT.FLOWER, MAT.MOSS, MAT.VINE]);
const WATERY = new Set<number>([MAT.WATER, MAT.SALT_WATER]);
const LOOSE = new Set<number>([MAT.SALT, MAT.SOIL, MAT.WET_SOIL, MAT.SAND, MAT.GRAVEL, MAT.ASH, MAT.SAWDUST, MAT.SNOW]);

const firm = (id: number): boolean => (MAT_STATE[id] === STATE_SOLID || MAT_STATE[id] === STATE_POWDER) && !CLEARABLE.has(id) && id !== MAT.TREE;

function groundRow(grid: Grid, x: number, from: number, to: number): number {
  for (let y = Math.max(0, from); y <= Math.min(grid.height - 1, to); y++) if (firm(grid.type[y * grid.width + x])) return y;
  return -1;
}

/** Ore counts only where it lies in rock: stone close by on some side. */
function inRock(grid: Grid, x: number, y: number): boolean {
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [1, -1], [-1, 1]]) {
    for (let k = 1; k <= 12; k++) {
      const cx = x + dx * k;
      const cy = y + dy * k;
      if (!grid.inBounds(cx, cy)) break;
      const id = grid.type[cy * grid.width + cx];
      if (id === MAT.STONE) return true;
      if (!ORE_OF.has(id)) break;
    }
  }
  return false;
}

/** The ore a gallery heads for next: the nearest ahead of the face, at a height it can reach. */
function lodeAhead(grid: Grid, b: Bore, want: ReadonlySet<Raw>): { x: number; y: number } | undefined {
  if (b.done) return undefined;
  const from = b.x + b.dir * b.floors.length;
  for (let k = 0; k < 90; k++) {
    const cx = from + b.dir * k;
    if (cx < 0 || cx >= grid.width) return undefined;
    for (let cy = b.base + WINZE; cy >= Math.max(0, b.base - RAISE); cy--) {
      if (cy >= grid.height) continue;
      const ore = ORE_OF.get(grid.type[cy * grid.width + cx]);
      if (ore && want.has(ore) && inRock(grid, cx, cy)) return { x: cx, y: cy };
    }
  }
  return undefined;
}

/** Ore left over the roof or under the floor of the part already driven. */
function leftBehind(grid: Grid, b: Bore, want: ReadonlySet<Raw>): { k: number; i: number } | undefined {
  for (let k = 0; k < b.floors.length; k++) {
    const cx = b.x + b.dir * k;
    const floor = b.floors[k];
    for (let cy = Math.max(0, floor - RAISE); cy < Math.min(grid.height, floor + WINZE); cy++) {
      const i = cy * grid.width + cx;
      const ore = ORE_OF.get(grid.type[i]);
      if (ore && want.has(ore) && inRock(grid, cx, cy)) return { k, i };
    }
  }
  return undefined;
}

/** Where the miner of this gallery stands to work at column k. */
export const boreStand = (b: Bore, k: number): number => b.x + b.dir * Math.max(-3, k - 3);

/**
 * A gallery with ore of a wanted kind still to get: one already driven, or a new mouth opened at
 * the foot of the rock that holds it.
 */
export function boreFor(grid: Grid, store: Store, x: number, y: number, want: ReadonlySet<Raw>): { bore: Bore; k: number } | undefined {
  for (const bore of store.bores ?? []) {
    if (lodeAhead(grid, bore, want)) return { bore, k: bore.floors.length };
    const left = leftBehind(grid, bore, want);
    if (left) return { bore, k: left.k };
  }
  if ((store.bores?.length ?? 0) >= MOST_GALLERIES) return undefined;
  // the long walk along the rock is only worth it when there is such ore to be had at all
  const ids = new Set<number>([...want].map((r) => SEAM[r]!));
  if (!grid.type.some((id) => ids.has(id))) return undefined;
  // a new mouth: walk out from here both ways to the first wall of rock
  for (let r = 4; r < grid.width; r++) {
    for (const dir of [-1, 1] as const) {
      const cx = x + r * dir;
      if (cx < 4 || cx >= grid.width - 4) continue;
      const base = groundRow(grid, cx - dir * 3, y - 16, y + 20);
      if (base < BORE_HIGH + 2) continue;
      // a mouth is opened from under the open sky, never from inside another working
      let sky = true;
      for (let cy = 0; sky && cy < base - BORE_HIGH; cy++) sky = !ROCK.has(grid.type[cy * grid.width + cx - dir * 3]);
      if (!sky) continue;
      let rock = 0;
      for (let cy = base - 10; cy < base; cy++) if (ROCK.has(grid.type[cy * grid.width + cx])) rock++;
      if (rock < 8 || (store.bores ?? []).some((o) => o.dir === dir && Math.abs(o.x - cx) < 8)) continue;
      const bore: Bore = { x: cx, dir, base, floors: [] };
      if (lodeAhead(grid, bore, want)) return { bore, k: 0 };
    }
  }
  return undefined;
}

/**
 * One stroke in a gallery. Adds what came away to the miner's basket; true when it is time to
 * carry it out, or nothing more can be done here.
 */
export function boreStroke(
  grid: Grid, rng: XorShift32, store: Store, bore: Bore, b: BodyState, want: ReadonlySet<Raw>
): boolean {
  const w = grid.width;
  const load = (b.load ??= {});
  const take = (i: number): void => {
    const id = grid.type[i];
    const raw = ORE_OF.get(id) ?? (id === MAT.STONE ? 'stone' : undefined);
    if (raw) load[raw] = (load[raw] ?? 0) + 1;
  };
  const clear = (i: number, fill = false): void => {
    take(i);
    const cx = i % w;
    const cy = (i / w) | 0;
    grid.setCell(cx, cy, fill ? MAT.STONE : MAT.EMPTY, rng);
    grid.wakeCell(cx, cy);
  };
  const full = (): boolean =>
    Object.entries(load).reduce((n, [raw, v]) => n + (raw === 'stone' ? 0 : v!), 0) >= 24 + 8 * (b.metal ?? 0) || (load.stone ?? 0) >= 160;
  if (!(store.bores ??= []).includes(bore)) store.bores.push(bore);

  const lode = lodeAhead(grid, bore, want);
  if (!lode) {
    // nothing further in: bring down what is left around the gallery
    let blows = 6;
    for (let left = leftBehind(grid, bore, want); left && blows > 0; left = leftBehind(grid, bore, want), blows--) {
      const under = ((left.i / w) | 0) >= bore.floors[left.k];
      // what comes out of the floor is packed with waste rock, so no one falls in
      clear(left.i, under);
      // the way up to it: a narrow raise cut from the gallery roof
      if (!under) {
        const x = left.i % w;
        for (let cy = bore.floors[left.k] - BORE_HIGH - 1; cy > ((left.i / w) | 0); cy--) if (ROCK.has(grid.type[cy * w + x])) clear(cy * w + x);
      }
    }
    return blows === 6 || full();
  }
  const k = bore.floors.length;
  const cx = bore.x + bore.dir * k;
  if (cx < 2 || cx >= w - 2) return (bore.done = true);
  const last = k ? bore.floors[k - 1] : bore.base;
  const aim = Math.max(bore.base - RISE, Math.min(bore.base + SINK, lode.y + 6));
  // one row every other column: a slope anyone can walk
  const floor = last + (k % 2 === 0 ? Math.sign(aim - last) : 0);
  if (floor < BORE_HIGH + 1 || floor >= grid.height) return true;
  // water, lava or somebody's wall ahead, or daylight: the gallery goes no further
  let rock = false;
  for (let cy = floor - BORE_HIGH; cy < floor; cy++) {
    for (const ax of [cx, cx + bore.dir * 2]) {
      const id = grid.type[cy * w + ax];
      if (MAT_STATE[id] === STATE_LIQUID || id === MAT.WALL) return (bore.done = true);
    }
  }
  for (let ax = cx; !rock && Math.abs(ax - cx) < 4 && ax >= 0 && ax < w; ax += bore.dir) {
    for (let cy = Math.max(0, floor - STOPE); !rock && cy < floor; cy++) rock = ROCK.has(grid.type[cy * w + ax]);
  }
  if (!rock) return (bore.done = true);
  for (let cy = Math.max(0, floor - STOPE); cy < floor; cy++) {
    const i = cy * w + cx;
    const id = grid.type[i];
    if (cy >= floor - BORE_HIGH ? ROCK.has(id) || LOOSE.has(id) : ORE_OF.has(id) && want.has(ORE_OF.get(id)!)) clear(i);
  }
  // something to walk on
  if (!firm(grid.type[floor * w + cx])) {
    grid.setCell(cx, floor, MAT.STONE, rng);
    grid.wakeCell(cx, floor);
  }
  bore.floors.push(floor);
  return full();
}

/** The gallery someone is standing in, if any. */
export function inBore(store: Store, x: number, y: number): Bore | undefined {
  return store.bores?.find((b) => {
    const k = (x - b.x) * b.dir;
    return k >= 1 && k < b.floors.length + 2 && y < b.base + SINK + 2 && y > b.base - RISE - BORE_HIGH;
  });
}

// ---- levelling ----

export interface Span { from: number; to: number; level: number }

/** The row the ground of column x ought to come to, easing towards neighbouring floors. */
function levelAt(x: number, level: number, keep: Span[]): number {
  let at = level;
  for (const s of keep) {
    const d = x < s.from ? s.from - x : x > s.to ? x - s.to : 0;
    const give = Math.floor(d / 2);
    at = Math.max(s.level - give, Math.min(s.level + give, at));
  }
  return at;
}

/**
 * The columns under each body of water big enough to drink from. Taken once, when levelling
 * starts: a pond drunk low is still a pond, and is not to be filled in.
 */
export function ponds(grid: Grid, below = 0, least = 70): Array<[number, number]> {
  const w = grid.width;
  const seen = new Uint8Array(grid.type.length);
  const found: Array<[number, number]> = [];
  for (let start = 0; start < grid.type.length; start++) {
    if (seen[start] || grid.type[start] !== MAT.WATER) continue;
    seen[start] = 1;
    const queue = [start];
    let cells = 0;
    let from = w;
    let to = 0;
    let deep = false;
    while (queue.length) {
      const i = queue.pop()!;
      cells++;
      deep ||= i >= below * w;
      from = Math.min(from, i % w);
      to = Math.max(to, i % w);
      for (const n of [i - 1, i + 1, i - w, i + w]) {
        if (n >= 0 && n < grid.type.length && !seen[n] && grid.type[n] === MAT.WATER) {
          seen[n] = 1;
          queue.push(n);
        }
      }
    }
    // a few cells short of this is a puddle
    if (cells >= least && deep) found.push([from - 2, to + 2]);
  }
  return found;
}

/** What column x needs: rows to fill, to drain or to cut, or nothing. */
function columnWork(grid: Grid, x: number, to: number): 'fill' | 'cut' | 'drain' | undefined {
  const w = grid.width;
  const top = groundRow(grid, x, to - 14, to + 18);
  if (top < 0) return undefined;
  for (let cy = Math.max(0, to - 10); cy < grid.height && cy <= to + 2; cy++) if (grid.type[cy * w + x] === MAT.TREE) return undefined;
  if (top > to) {
    // a lake is left alone; a pool is not
    if (top - to > 16) return undefined;
    return 'fill';
  }
  for (let cy = Math.max(0, to - 8); cy < top; cy++) if (WATERY.has(grid.type[cy * w + x])) return 'drain';
  if (top === to) return undefined;
  // only loose ground is shovelled; a hill of rock is not a bump
  for (let cy = top; cy < to; cy++) {
    const id = grid.type[cy * w + x];
    if (!LOOSE.has(id) && !CLEARABLE.has(id)) return undefined;
  }
  return to - top <= 14 ? 'cut' : undefined;
}

/** The nearest column of the village ground that still wants work. */
export function gradeColumn(grid: Grid, x: number, ground: Span, keep: Span[]): number {
  for (let r = 0; r <= ground.to - ground.from; r++) {
    for (const s of r ? [-1, 1] : [1]) {
      const cx = x + r * s;
      if (cx < ground.from || cx > ground.to || cx < 0 || cx >= grid.width || keep.some((k) => cx >= k.from && cx <= k.to)) continue;
      if (columnWork(grid, cx, levelAt(cx, ground.level, keep))) return cx;
    }
  }
  return -1;
}

/** A few barrowloads at and beside column x. True if anything was moved. */
export function gradeStroke(grid: Grid, rng: XorShift32, x: number, ground: Span, keep: Span[]): boolean {
  const w = grid.width;
  let moved = false;
  for (const cx of [x, x + 1, x - 1, x + 2, x - 2]) {
    if (cx < ground.from || cx > ground.to || cx < 0 || cx >= w || keep.some((k) => cx >= k.from && cx <= k.to)) continue;
    const to = levelAt(cx, ground.level, keep);
    const work = columnWork(grid, cx, to);
    if (!work) continue;
    const set = (cy: number, id: typeof MAT.SOIL | typeof MAT.EMPTY): void => {
      grid.setCell(cx, cy, id, rng);
      grid.wakeCell(cx, cy);
      moved = true;
    };
    for (let cy = Math.max(0, to - 8); cy < to; cy++) if (WATERY.has(grid.type[cy * w + cx])) set(cy, MAT.EMPTY);
    const top = groundRow(grid, cx, to - 14, to + 18);
    if (work === 'fill') {
      // from the bottom up, so nothing is left hanging
      for (let cy = top - 1, n = 6; cy >= to && n > 0; cy--, n--) set(cy, MAT.SOIL);
    } else if (work === 'cut') {
      for (let cy = top, n = 5; cy < to && n > 0; cy++, n--) set(cy, MAT.EMPTY);
    }
  }
  return moved;
}
