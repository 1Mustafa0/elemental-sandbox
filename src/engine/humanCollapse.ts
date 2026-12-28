/**
 * What is built stands on the ground: dig that away and it comes down. Timber breaks into
 * sawdust and stone into gravel, which fall like any other loose stuff, and whoever lived there
 * has to build again.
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

/** Breaks every built cell inside the rectangle into loose rubble. */
function crumble(grid: Grid, rng: XorShift32, x0: number, x1: number, y0: number, y1: number): void {
  for (let y = Math.max(0, y0); y < Math.min(grid.height, y1); y++) {
    for (let x = Math.max(0, x0); x < Math.min(grid.width, x1); x++) {
      const i = y * grid.width + x;
      const id = grid.type[i];
      if ((id !== MAT.WOOD && id !== MAT.STONE) || grid.seed[i] < PART_MIN || grid.seed[i] === PART.PLANK) continue;
      grid.setCell(x, y, id === MAT.WOOD ? MAT.SAWDUST : MAT.GRAVEL, rng);
      grid.wakeCell(x, y);
    }
  }
}

/** Looks under every house, the pavilion and the mill. Returns what fell, for the village log. */
export function collapse(entities: Entity[], grid: Grid, rng: XorShift32): string[] {
  const store = storeOf(grid);
  const bodies = entities.flatMap((e) => (e.body?.kind === 'human' ? [e.body] : []));
  const fallen: string[] = [];

  const homes = new Map<number, number>();
  for (const b of bodies) if (b.home !== undefined && b.homeY !== undefined && (b.built ?? 0) > 0) homes.set(b.home, b.homeY);
  for (const v of store.vacant ?? []) homes.set(v.x, v.floor);
  for (const [x, floor] of homes) {
    if (!undermined(grid, x, floor, 17)) continue;
    crumble(grid, rng, x - 3, x + 20, floor - 20, floor);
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
    crumble(grid, rng, x - 3, x + 14, floor - 22, floor);
    for (const b of bodies) if (b.hallX === x) b.hallX = b.hallY = undefined;
    fallen.push('The pavilion fell in');
  }

  const m = store.mill;
  if (m && m.rows > 0 && undermined(grid, m.x, m.floor, 11)) {
    crumble(grid, rng, m.x - 2, m.x + 13, m.floor - 23, m.floor);
    store.mill = undefined;
    fallen.push('The mill fell in');
  }
  return fallen;
}
