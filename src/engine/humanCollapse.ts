/**
 * What is built stands on the ground: dig that away and it comes down in a heap of timber and
 * blocks. The builders carry the wreckage off, keep the wood, and fill the hole.
 */
import { Entity, MAT } from '../types/sandbox';
import type { Grid } from './grid';
import type { XorShift32 } from './rng';
import { PART, PART_MIN } from './plantShape';
import { MAT_STATE, STATE_POWDER, STATE_SOLID } from './materialsTable';
import { storeOf } from './humanTown';

/** How much of its width a building can stand over thin air. */
const OVERHANG = 0.4;

export function undermined(grid: Grid, x: number, floor: number, wide: number): boolean {
  if (floor < 0 || floor >= grid.height) return false;
  let gone = 0;
  for (let cx = x; cx < x + wide; cx++) {
    const state = cx >= 0 && cx < grid.width ? MAT_STATE[grid.type[floor * grid.width + cx]] : STATE_SOLID;
    if (state !== STATE_SOLID && state !== STATE_POWDER) gone++;
  }
  return gone >= wide * OVERHANG;
}

const gives = (grid: Grid, i: number): boolean => {
  const state = MAT_STATE[grid.type[i]];
  return state !== STATE_SOLID && state !== STATE_POWDER;
};

/** A broken piece drops until something holds it up. Returns where it comes to rest. */
function drop(grid: Grid, rng: XorShift32, i: number): number {
  const w = grid.width;
  const x = i % w;
  let y = (i / w) | 0;
  while (y + 1 < grid.height && gives(grid, (y + 1) * w + x)) y++;
  const to = y * w + x;
  if (to === i) return i;
  const id = grid.type[i];
  grid.setCell(x, (i / w) | 0, MAT.EMPTY, rng);
  grid.setCell(x, y, id, rng);
  grid.seed[to] %= PART_MIN; // loose timber now, no longer a wall or a door
  grid.wakeCell(x, y);
  grid.wakeCell(x, (i / w) | 0);
  return to;
}

/** Brings a building down: its timber and blocks land in a heap, to be cleared away. */
function wreck(grid: Grid, rng: XorShift32, x0: number, x1: number, floor: number, high: number): void {
  const cells: number[] = [];
  // lowest first, so that the pieces stack
  for (let y = Math.min(grid.height, floor) - 1; y >= Math.max(0, floor - high); y--) {
    for (let x = Math.max(0, x0); x < Math.min(grid.width, x1); x++) {
      const i = y * grid.width + x;
      const id = grid.type[i];
      if ((id !== MAT.WOOD && id !== MAT.STONE) || grid.seed[i] < PART_MIN || grid.seed[i] === PART.PLANK) continue;
      grid.seed[i] %= PART_MIN;
      cells.push(drop(grid, rng, i));
    }
  }
  (storeOf(grid).ruins ??= []).push({ x0: x0 + 1, x1: x1 - 1, floor, cells });
}

/** Wreckage dug under again falls further. */
function settleRuins(grid: Grid, rng: XorShift32): void {
  for (const r of storeOf(grid).ruins ?? []) {
    r.cells.sort((a, b) => b - a);
    r.cells = r.cells.filter((i) => grid.type[i] === MAT.WOOD || grid.type[i] === MAT.STONE).map((i) => drop(grid, rng, i));
  }
}

export interface Mend {
  what: 'clear' | 'fill';
  /** The column being worked on, and the solid ground beside it to stand on. */
  x: number;
  stand: number;
  /** Which way the hole lies from there. */
  dir: 1 | -1;
  floor: number;
  site: { x0: number; x1: number; floor: number };
}

/** The next piece of putting right: wreckage to carry off, or a hole by a house to fill. */
export function mendJob(grid: Grid, homes: Array<[number, number]>, from: number): Mend | undefined {
  const store = storeOf(grid);
  const w = grid.width;
  const sites = [...(store.ruins ?? []), ...homes.map(([x, floor]) => ({ x0: x - 2, x1: x + 19, floor, cells: [] as number[] }))];
  for (const site of sites) {
    const { x0, x1, floor } = site;
    let fire = false;
    for (let x = Math.max(0, x0); x < Math.min(w, x1) && !fire; x++) {
      for (let y = Math.max(0, floor - 6); y < Math.min(grid.height, floor + 30); y++) {
        const id = grid.type[y * w + x];
        if (id === MAT.FIRE || id === MAT.BLUE_FIRE || id === MAT.LAVA) fire = true;
      }
    }
    if (fire) continue; // the fire is dealt with first
    let column = site.cells.length ? site.cells[0] % w : -1;
    const what = column >= 0 ? 'clear' as const : 'fill' as const;
    // work goes on from whichever side the worker is on: nobody has to cross the hole to start
    const dir: 1 | -1 = from <= (x0 + x1) / 2 ? 1 : -1;
    for (let k = 0; column < 0 && k < x1 - x0; k++) {
      const x = dir > 0 ? x0 + k : x1 - 1 - k;
      if (x >= 0 && x < w && grid.type[floor * w + x] === MAT.EMPTY) column = x;
    }
    if (column < 0) continue;
    const solid = (x: number): boolean => x >= 0 && x < w && !gives(grid, floor * w + x);
    for (let d = 1; d < 60; d++) {
      const stand = column - dir * d;
      if (solid(stand)) return { what, x: column, stand, dir, floor, site };
    }
  }
  if (store.ruins) store.ruins = store.ruins.filter((r) => r.cells.length > 0 || hasHole(grid, r));
  return undefined;
}

const hasHole = (grid: Grid, r: { x0: number; x1: number; floor: number }): boolean => {
  for (let x = Math.max(0, r.x0); x < Math.min(grid.width, r.x1); x++) if (grid.type[r.floor * grid.width + x] === MAT.EMPTY) return true;
  return false;
};

/** One stroke of work on it: a few pieces carried to the wood pile, or a few spadefuls of earth. */
export function mendStroke(grid: Grid, rng: XorShift32, job: Mend): void {
  const store = storeOf(grid);
  const w = grid.width;
  if (job.what === 'clear') {
    const ruin = store.ruins?.find((r) => r === job.site);
    if (!ruin) return;
    ruin.cells.sort((a, b) => a - b); // from the top of the heap
    let timber = 0;
    for (const i of ruin.cells.splice(0, 6)) {
      if (grid.type[i] === MAT.WOOD) timber++;
      else if (grid.type[i] !== MAT.STONE) continue;
      grid.setCell(i % w, (i / w) | 0, MAT.EMPTY, rng);
      grid.wakeCell(i % w, (i / w) | 0);
    }
    if (timber) store.logs = (store.logs ?? 0) + Math.ceil(timber / 3);
    return;
  }
  const beside = grid.type[job.floor * w + job.stand];
  const earth = beside === MAT.WET_SOIL ? MAT.WET_SOIL : MAT.SOIL;
  let left = 12;
  for (let y = job.floor; y >= job.floor - 2 && left > 0; y--) {
    for (let d = 0; d < 6 && left > 0; d++) {
      const x = job.x + d * job.dir;
      if (x < 0 || x >= w || y < 0 || grid.type[y * w + x] !== MAT.EMPTY) continue;
      grid.setCell(x, y, earth, rng);
      grid.wakeCell(x, y);
      left--;
    }
  }
}

/** Looks under every house, the pavilion and the mill. Returns what fell, for the village log. */
export function collapse(entities: Entity[], grid: Grid, rng: XorShift32): string[] {
  const store = storeOf(grid);
  const bodies = entities.flatMap((e) => (e.body?.kind === 'human' ? [e.body] : []));
  const fallen: string[] = [];
  settleRuins(grid, rng);

  const homes = new Map<number, number>();
  for (const b of bodies) if (b.home !== undefined && b.homeY !== undefined && (b.built ?? 0) > 0) homes.set(b.home, b.homeY);
  for (const v of store.vacant ?? []) homes.set(v.x, v.floor);
  for (const [x, floor] of homes) {
    if (!undermined(grid, x, floor, 17)) continue;
    wreck(grid, rng, x - 3, x + 20, floor, 20);
    for (const b of bodies) {
      if (b.home !== x) continue;
      b.home = b.homeY = b.goal = b.to = undefined;
      b.built = 0;
      b.indoors = false;
    }
    store.vacant = store.vacant?.filter((v) => v.x !== x);
    fallen.push('A house fell in: the ground under it was gone');
  }

  const halls = new Map<number, number>();
  for (const b of bodies) if (b.hallX !== undefined && b.hallY !== undefined) halls.set(b.hallX, b.hallY);
  for (const [x, floor] of halls) {
    if (!undermined(grid, x, floor, 11)) continue;
    wreck(grid, rng, x - 3, x + 14, floor, 22);
    for (const b of bodies) if (b.hallX === x) b.hallX = b.hallY = undefined;
    fallen.push('The pavilion fell in');
  }

  const m = store.mill;
  if (m && m.rows > 0 && undermined(grid, m.x, m.floor, 11)) {
    wreck(grid, rng, m.x - 2, m.x + 13, m.floor, 23);
    store.mill = undefined;
    fallen.push('The mill fell in');
  }
  return fallen;
}
