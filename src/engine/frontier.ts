/**
 * Settling land the player shaped by hand. The village preset comes with level ground and a mine;
 * drawn land has neither, so the villagers level their own house plots and tunnel into whatever
 * hill holds the ore.
 */
import { MAT, type BodyState } from '../types/sandbox';
import type { Grid } from './grid';
import { XorShift32 } from './rng';
import type { Store } from './humanTown';
import { MAT_STATE, STATE_POWDER, STATE_SOLID } from './materialsTable';

/** Land with no street and no mine marked out on it. */
export const isWild = (store: Store): boolean => !store.mine && !store.road;

/** How far into a hill a tunnel from its foot will reach. */
export const TUNNEL = 45;

const LOOSE = new Set<number>([MAT.SOIL, MAT.WET_SOIL, MAT.SAND]);
const WEEDS = new Set<number>([MAT.EMPTY, MAT.GRASS, MAT.SEED, MAT.FLOWER, MAT.MOSS, MAT.VINE]);

/** The first firm cell of a column between two rows, or -1. */
function surface(grid: Grid, x: number, from: number, to: number): number {
  for (let y = Math.max(0, from); y <= Math.min(grid.height - 1, to); y++) {
    const id = grid.type[y * grid.width + x];
    const st = MAT_STATE[id];
    if ((st === STATE_SOLID || st === STATE_POWDER) && !WEEDS.has(id) && id !== MAT.TREE) return y;
  }
  return -1;
}

const tried = new WeakMap<BodyState, number>();

/**
 * Find a patch of earth or sand that is nearly level and level it: high spots are cut away and
 * hollows filled. `fits` has the last word. Returns the left post and floor, or undefined.
 */
export function levelPlot(
  grid: Grid, b: BodyState, x: number, y: number, span: number, margin: number, tall: number,
  fits: (wx: number, floor: number, cols: [number, number]) => boolean,
  fell: (i: number, rng: XorShift32) => void
): { x: number; floor: number } | undefined {
  // a long search, so not at every turn of the head
  const wait = tried.get(b) ?? 0;
  if (wait > 0) {
    tried.set(b, wait - 1);
    return undefined;
  }
  tried.set(b, 40);
  const w = grid.width;
  let timber = 0;
  for (let i = 0; i < grid.type.length; i++) if (grid.type[i] === MAT.TREE) timber++;
  for (const clearing of [false, true]) for (let r = 0; r <= 120; r += 2) {
    for (const s of r ? [-1, 1] : [1]) {
      const wx = x + r * s;
      const left = wx - margin;
      const right = wx + span + margin;
      if (left < 0 || right >= w) continue;
      const tops: number[] = [];
      for (let cx = left; cx < right; cx++) {
        const top = surface(grid, cx, y - 12, y + 14);
        if (top < 0 || !LOOSE.has(grid.type[top * w + cx])) break;
        tops.push(top);
      }
      if (tops.length < right - left) continue;
      const sorted = [...tops].sort((p, q) => p - q);
      const floor = sorted[sorted.length >> 1];
      if (sorted[sorted.length - 1] - sorted[0] > 8 || floor < y + 1 || floor > y + 10 || floor < tall + 2) continue;
      // the edges must still be a step anyone can take, or the levelling would leave a wall
      const meets = [left - 2, left - 1, right, right + 1].every((cx) => {
        if (cx < 0 || cx >= w) return true;
        const top = surface(grid, cx, floor - 12, floor + 12);
        return top >= 0 && Math.abs(top - floor) <= 2;
      });
      if (!meets) continue;
      let clear = true;
      let inWay = 0;
      for (let cx = left; clear && cx < right; cx++) {
        for (let cy = floor - tall; cy <= floor + 3 && clear; cy++) {
          const id = grid.type[cy * w + cx];
          // trees in the way are felled for the plot; buildings, rock and water are not moved
          if (id === MAT.TREE && cy < floor) inWay++;
          if (!WEEDS.has(id) && !LOOSE.has(id) && !(id === MAT.TREE && clearing) && !(cy >= floor && id === MAT.STONE)) clear = false;
        }
      }
      if (!clear || (inWay && timber - inWay < 80) || !fits(wx, floor, [left, right])) continue;
      const rng = new XorShift32(wx * 31 + floor + 1);
      // timber in the way is cut and stacked, not thrown away
      for (let cx = left; cx < right; cx++) {
        for (let cy = floor - tall; cy < floor; cy++) {
          if (grid.type[cy * w + cx] === MAT.TREE) fell(cy * w + cx, rng);
        }
      }
      for (let cx = left; cx < right; cx++) {
        for (let cy = floor - tall; cy < grid.height && cy <= floor + 8; cy++) {
          const id = grid.type[cy * w + cx];
          const fill = cy >= floor;
          if (fill ? !WEEDS.has(id) : id === MAT.EMPTY) continue;
          grid.setCell(cx, cy, fill ? MAT.SOIL : MAT.EMPTY, rng);
          grid.wakeCell(cx, cy);
        }
      }
      return { x: wx, floor };
    }
  }
  return undefined;
}

/** The cell of a deposit closest to someone standing at (x, y), within a tunnel's reach. */
export function deposit(grid: Grid, x: number, y: number, want: (g: Grid, i: number) => boolean, reach = TUNNEL): number {
  const w = grid.width;
  let best = -1;
  let near = Infinity;
  for (let cx = Math.max(0, x - reach); cx <= Math.min(w - 1, x + reach); cx++) {
    for (let cy = 0; cy < grid.height; cy++) {
      const i = cy * w + cx;
      if (grid.type[i] === MAT.EMPTY) continue;
      const d = Math.abs(cx - x) + Math.abs(cy - y);
      if (d < near && want(grid, i)) {
        near = d;
        best = i;
      }
    }
  }
  return best;
}

/** The place at the foot of a hill to dig from: as near the deposit as one can walk. */
export function foot(
  grid: Grid, x: number, y: number, want: (g: Grid, i: number) => boolean, walk: (from: number, to: number) => boolean
): number {
  const i = deposit(grid, x, y, want, grid.width);
  if (i < 0) return -1;
  const ore = i % grid.width;
  const step = ore > x ? 1 : -1;
  let at = x;
  while (at !== ore && walk(x, at + step)) at += step;
  return Math.abs(at - ore) <= TUNNEL ? at : -1;
}
