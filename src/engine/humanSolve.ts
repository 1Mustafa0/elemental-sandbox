import { BodyState, MAT } from '../types/sandbox';
import type { Grid } from './grid';
import type { XorShift32 } from './rng';
import { PART_MIN } from './plantShape';
import { MAT_STATE, STATE_LIQUID, STATE_POWDER, STATE_SOLID } from './materialsTable';
import { isDoorway, isPassablePlant } from './humanLife';

/**
 * Problem solving: someone who cannot get where they are going looks at what is in the way and
 * makes a way through it: a doorway cut in a wall, or steps cut up the side of a pit.
 */

/** How far ahead an obstacle is looked for, and the headroom a way through needs. */
const LOOK = 6;
const HEADROOM = 9;
/** Ticks between two bouts of work. */
export const SOLVE_BEAT = 15;

/** Can this cell be taken out without letting something worse in? */
export function canCut(grid: Grid, x: number, y: number): boolean {
  if (!grid.inBounds(x, y)) return false;
  const i = y * grid.width + x;
  const id = grid.type[i];
  if (id === MAT.EMPTY || id === MAT.WALL || isPassablePlant(id) || isDoorway(grid, i)) return false;
  if (MAT_STATE[id] !== STATE_SOLID && MAT_STATE[id] !== STATE_POWDER) return false;
  // house timbers and dressed stone are somebody's work
  if ((id === MAT.WOOD || id === MAT.STONE) && grid.seed[i] >= PART_MIN) return false;
  // never open a way for water or lava to pour through
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1]]) {
    if (grid.inBounds(x + dx, y + dy) && MAT_STATE[grid.type[(y + dy) * grid.width + x + dx]] === STATE_LIQUID) return false;
  }
  return true;
}

/**
 * The cells that must go next: those of the nearest blocked column ahead, topmost first. `floor`
 * is the row under the person's feet and `street` the level they want to be back up at.
 */
export function obstacle(grid: Grid, x: number, floor: number, street: number, dir: number): Array<[number, number]> {
  const climbing = street >= 0 && floor > street + 2;
  for (let k = 1; k <= LOOK; k++) {
    // a way out of a pit rises one step for every step forward
    const base = climbing ? Math.max(street, floor - k) : floor;
    const cells: Array<[number, number]> = [];
    let tall = 0;
    for (let y = base - HEADROOM; y < base; y++) {
      if (!canCut(grid, x + dir * k, y)) continue;
      cells.push([x + dir * k, y]);
      tall = Math.max(tall, base - y);
    }
    // a low bump is simply stepped over
    if (tall > (climbing ? 0 : 3)) return cells;
  }
  return [];
}

/** One bout of work. What comes out in stone or timber is kept. */
export function cutWay(grid: Grid, rng: XorShift32, b: BodyState, cells: Array<[number, number]>): void {
  const bite = (b.knows ?? 0) & 1 ? 4 : 2;
  for (const [x, y] of cells.slice(0, bite)) {
    const id = grid.type[y * grid.width + x];
    if (id === MAT.STONE) b.stone = Math.min(12, (b.stone ?? 0) + 1);
    else if (id === MAT.WOOD) b.wood = Math.min(12, (b.wood ?? 0) + 1);
    grid.setCell(x, y, MAT.EMPTY, rng);
    grid.wakeCell(x, y);
  }
}
