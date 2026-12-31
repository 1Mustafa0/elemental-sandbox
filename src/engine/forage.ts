/**
 * Gathering before farming: fruit picked from grown trees, which are left standing, and fish
 * taken from ponds. Both are found by looking at the land, so they work on any map.
 */
import { MAT, type Entity } from '../types/sandbox';
import type { Grid } from './grid';
import { storeOf } from './humanTown';
import { DAY_TICKS } from './dayTicks';
import { young } from './forestry';

/** How long a picked tree takes to bear again. */
const RIPENS = DAY_TICKS / 2;
/** Trees this close together share one crop. */
const PATCH = 12;

export interface Fruit { x: number; y: number }

const crowns = new WeakMap<Grid, { at: number; list: Fruit[] }>();

/** The top of every grown tree, one to a patch. Looked at afresh every couple of seconds. */
function orchard(grid: Grid): Fruit[] {
  const now = storeOf(grid).now ?? 0;
  const seen = crowns.get(grid);
  if (seen && now >= seen.at && now - seen.at < 120) return seen.list;
  const w = grid.width;
  const best = new Map<number, Fruit>();
  for (let i = 0; i < grid.type.length; i++) {
    if (grid.type[i] !== MAT.TREE) continue;
    const x = i % w;
    const patch = Math.floor(x / PATCH);
    // the first met in a patch is its highest
    if (best.has(patch)) continue;
    // a sapling bears nothing: there must be a good height of tree under the top
    let tall = 0;
    while (tall < 10 && i + tall * w < grid.type.length && grid.type[i + tall * w] === MAT.TREE) tall++;
    if (tall >= 8) best.set(patch, { x, y: (i / w) | 0 });
  }
  const list = [...best.values()];
  crowns.set(grid, { at: now, list });
  return list;
}

/** How many patches of trees are left standing for their fruit, while there is timber to spare. */
const KEPT = 2;

/** Whether the tree at column x is one of the last few, to be picked and not felled. */
export function spared(grid: Grid, x: number): boolean {
  const store = storeOf(grid);
  // with a tree farm every wild tree is for felling, and only the farm's young ones are left
  if (store.grove) return young(grid, store.grove, x) ?? false;
  // a village short of timber takes what there is
  if (!store.roofed || (store.wood ?? 0) + (store.logs ?? 0) < 12) return false;
  const trees = orchard(grid);
  return trees.length <= KEPT && trees.some((t) => Math.abs(t.x - x) <= PATCH);
}

/** Crowns with fruit on them now. */
export function ripe(grid: Grid): Fruit[] {
  const store = storeOf(grid);
  const now = store.now ?? 0;
  return orchard(grid).filter((f) => (store.picked?.[Math.floor(f.x / PATCH)] ?? 0) <= now);
}

/** The column of the nearest ripe tree that can be walked to, or -1. */
export function fruitTree(grid: Grid, x: number, walk: (to: number) => boolean): number {
  const near = ripe(grid).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
  // a trunk is in the way of anyone coming from its far side, so either side will do
  for (const f of near.slice(0, 4)) {
    const at = [f.x - 2, f.x + 3].sort((a, b) => Math.abs(a - x) - Math.abs(b - x)).find(walk);
    if (at !== undefined) return at;
  }
  return -1;
}

/** Take the crop of the tree at column x. False if there is none left. */
export function pickFruit(grid: Grid, x: number): boolean {
  const tree = ripe(grid).find((f) => Math.abs(f.x - x) <= 5);
  if (!tree) return false;
  const store = storeOf(grid);
  (store.picked ??= {})[Math.floor(tree.x / PATCH)] = (store.now ?? 0) + RIPENS;
  return true;
}

/** Whether there is enough water about column x for fish to live in. */
export function fishable(grid: Grid, x: number): boolean {
  const w = grid.width;
  let water = 0;
  for (let cx = Math.max(0, x - 8); cx <= Math.min(w - 1, x + 8); cx++) {
    for (let y = 0; y < grid.height; y++) if (grid.type[y * w + cx] === MAT.WATER) water++;
    if (water >= 60) return true;
  }
  return false;
}

/** Fish anyone can see: the ones swimming in the world, put there or not. */
const fishes = (grid: Grid, things: readonly Entity[]): Entity[] =>
  things.filter((e) => {
    if (e.kind !== 'fish') return false;
    const x = Math.round(e.x);
    const y = Math.round(e.y);
    return x >= 0 && y >= 0 && x < grid.width && y < grid.height && grid.type[y * grid.width + x] === MAT.WATER;
  });

/** A dry column at the edge of the water holding the nearest fish that can be walked to, or -1. */
export function fishBank(grid: Grid, things: readonly Entity[], x: number, walk: (to: number) => boolean): number {
  for (const f of fishes(grid, things).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))) {
    const row = Math.round(f.y) * grid.width;
    for (const dir of x < f.x ? [-1, 1] : [1, -1]) {
      let cx = Math.round(f.x);
      while (cx > 0 && cx < grid.width - 1 && grid.type[row + cx] === MAT.WATER) cx += dir;
      const at = cx + dir;
      if (at >= 0 && at < grid.width && walk(at)) return at;
    }
  }
  return -1;
}

/** How far out from the bank a line can be cast. */
const CAST = 30;

export const fishNear = (grid: Grid, things: readonly Entity[], x: number): boolean => fishes(grid, things).some((f) => Math.abs(f.x - x) <= CAST);

/** Take one fish within a cast of column x out of the water. */
export function catchFish(grid: Grid, things: Entity[], x: number): boolean {
  const fish = fishes(grid, things).find((f) => Math.abs(f.x - x) <= CAST);
  if (!fish) return false;
  things.splice(things.indexOf(fish), 1);
  return true;
}
