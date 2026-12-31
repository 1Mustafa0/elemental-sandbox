/**
 * Tree farming (iron age on): a stretch of level ground is set apart for timber. The wild trees
 * are all cut down and do not come back; saplings are planted on the farm, grown, felled and
 * planted again.
 */
import { MAT } from '../types/sandbox';
import type { Grid } from './grid';
import type { XorShift32 } from './rng';
import { growPart, plantHeight } from './plantShape';
import { MAT_STATE, STATE_POWDER, STATE_SOLID } from './materialsTable';
import { has } from './techTree';
import { storeOf, type Store } from './humanTown';

export interface Grove {
  x: number;
  /** the ground row the trees stand on */
  floor: number;
  wide: number;
  /** left trunk column of each planting place */
  spots: number[];
}

const SPACING = 14;
/** village steps (half seconds) for a sapling to gain one cell of height */
const GROW_EVERY = 16;
const HEADROOM = 24;

const cell = (grid: Grid, x: number, y: number): number => grid.type[y * grid.width + x];

/** Level ground with open sky above; wild trees standing there will be cleared anyway. */
function fit(grid: Grid, x: number, floor: number): boolean {
  if (floor < HEADROOM || floor >= grid.height) return false;
  const under = cell(grid, x, floor);
  if (under === MAT.TREE || (MAT_STATE[under] !== STATE_SOLID && MAT_STATE[under] !== STATE_POWDER)) return false;
  for (let h = 1; h <= HEADROOM; h++) {
    const id = cell(grid, x, floor - h);
    if (id !== MAT.EMPTY && id !== MAT.GRASS && id !== MAT.FLOWER && id !== MAT.TREE) return false;
  }
  return true;
}

/** Looks for ground near the village that nothing else is using. */
export function findGrove(grid: Grid, busy: Array<[number, number]>, centre: number, floor: number, reach: (x: number) => boolean = () => true): Grove | undefined {
  const surface = (x: number): number => {
    for (let y = floor - 20; y <= floor + 20; y++) if (fit(grid, x, y)) return y;
    return -1;
  };
  for (const trees of [4, 3, 2, 1]) {
    const wide = trees * SPACING + 2;
    for (let r = 0; r < grid.width; r++) {
      for (const x of [centre - r - wide, centre + r]) {
        if (x < 2 || x + wide >= grid.width - 2 || busy.some(([a, b]) => x < b && x + wide > a)) continue;
        const level = surface(x + 1);
        if (level < 0) continue;
        let flat = true;
        for (let cx = x + 1; flat && cx < x + wide; cx++) flat = fit(grid, cx, level);
        // across water or a cliff it would be no use to anyone
        if (flat && reach(x + 5)) return { x, floor: level, wide, spots: Array.from({ length: trees }, (_, i) => x + 7 + i * SPACING) };
      }
    }
  }
  return undefined;
}

/** How high the trunk at a planting place has got; 0 when nothing is planted there. */
export function heightAt(grid: Grid, grove: Grove, spot: number): number {
  let n = 0;
  while (n < HEADROOM && cell(grid, spot, grove.floor - 1 - n) === MAT.TREE) n++;
  return n;
}
export const grown = (grid: Grid, grove: Grove, spot: number): boolean => heightAt(grid, grove, spot) > plantHeight(MAT.TREE, spot);

/** True where a tree farm's young tree stands and must be left to grow. */
export function young(grid: Grid, grove: Grove, x: number): boolean | undefined {
  if (x < grove.x || x >= grove.x + grove.wide) return undefined;
  return grove.spots.some((s) => x >= s - 1 && x <= s + 2 && !grown(grid, grove, s));
}

function sprout(grid: Grid, rng: XorShift32, x: number, y: number, level: number): void {
  grid.setCell(x, y, MAT.TREE, rng);
  growPart(grid, rng, MAT.TREE, x, y, level);
  grid.wakeCell(x, y);
}

export function plantSapling(grid: Grid, rng: XorShift32, grove: Grove, spot: number): void {
  if (heightAt(grid, grove, spot)) return;
  for (let k = 0; k < 3; k++) sprout(grid, rng, spot, grove.floor - 1 - k, k);
}

/** Runs every half second: the planted saplings gain height until they are full grown. */
export function growGrove(grid: Grid, rng: XorShift32): void {
  const store = storeOf(grid);
  const grove = store.grove;
  if (!grove || !has(store, 'forestry')) return;
  store.groveBeat = ((store.groveBeat ?? 0) + 1) % GROW_EVERY;
  if (store.groveBeat) return;
  for (const s of grove.spots) {
    const tall = heightAt(grid, grove, s);
    if (!tall || tall > plantHeight(MAT.TREE, s)) continue;
    const y = grove.floor - 1 - tall;
    if (cell(grid, s, y) === MAT.EMPTY) sprout(grid, rng, s, y, tall);
  }
}

/** The nearest wild trunk (any trunk off the farm), or -1. */
export function wildTree(grid: Grid, store: Store, x: number, isTrunk: (i: number) => boolean): number {
  const g = store.grove;
  if (!g) return -1;
  const w = grid.width;
  let best = -1;
  for (let i = 0; i < grid.type.length; i++) {
    if (grid.type[i] !== MAT.TREE) continue;
    const cx = i % w;
    if ((cx >= g.x && cx < g.x + g.wide) || (best >= 0 && Math.abs(cx - x) >= Math.abs(best - x)) || !isTrunk(i)) continue;
    best = cx;
  }
  return best;
}
