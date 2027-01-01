import { has } from './techTree';
import { storeOf } from './humanTown';
import { Entity, MAT, MatId } from '../types/sandbox';
import type { Grid } from './grid';
import type { XorShift32 } from './rng';
import { PART } from './plantShape';

/**
 * Invention: a problem the village keeps meeting is thought over by its handiest member until an
 * answer comes. The knowledge then passes from person to person, and only what people know is used.
 */

/** How to knap stone: opens the way to stone tools. */
export const TOOLS = 1;
/** Clearing growth from around the houses so fire cannot reach them. */
export const FIREBREAK = 2;
/** A well near home, to save the long walk to water. */
export const WELL = 4;
/** Warm coats against the winter. */
export const COATS = 8;
/** A plough: more grain from every cutting. */
export const PLOUGH = 16;
/** A handcart: more brought back from each trip for timber or stone. */
export const CART = 32;

/** Mark (grid.data) of the stone under a well. */
export const WELL_SPRING = 202;
export const WELL_DEPTH = 3;
export const WELL_ROWS = 8;

/** How long a problem has to be lived with before an answer comes, in ticks. */
const PONDER = 2400;
/** How long the new idea shows. */
const BRIGHT = 600;
/** Words carry this far. */
const EARSHOT = 24;
const FAR_FROM_WATER = 30;

function waterNear(grid: Grid, x: number, floor: number): boolean {
  for (let cx = Math.max(0, x - FAR_FROM_WATER); cx <= Math.min(grid.width - 1, x + FAR_FROM_WATER); cx++) {
    for (let y = Math.max(0, floor - 10); y <= Math.min(grid.height - 1, floor + 6); y++) {
      if (grid.type[y * grid.width + cx] === MAT.WATER) return true;
    }
  }
  return false;
}

/** Runs every half second with the rest of village life. */
export function invent(people: Entity[], grid: Grid): void {
  let known = 0;
  for (const e of people) {
    const b = e.body!;
    known |= b.knows ?? 0;
    if (b.idea) b.idea = Math.max(0, b.idea - 30);
    if (b.alarmFire) b.sawFire = true;
  }

  // word of mouth
  for (const e of people) {
    const b = e.body!;
    for (const o of people) {
      if (o !== e && o.body!.knows && Math.abs(o.body!.pts[2].x - b.pts[2].x) < EARSHOT) b.knows = (b.knows ?? 0) | o.body!.knows;
    }
  }

  const grown = people.filter((e) => e.body!.size === undefined);
  if (grown.length === 0 || grown.some((e) => e.body!.idea || e.body!.alarm !== undefined)) return;
  const thinker = grown.reduce((a, e) => ((e.body!.craft ?? 0) > (a.body!.craft ?? 0) ? e : a)).body!;

  const built = people.reduce((n, e) => n + (e.body!.built ?? 0), 0);
  const problem =
    !(known & FIREBREAK) && people.some((e) => e.body!.sawFire) ? FIREBREAK
    : !(known & TOOLS) && built >= 40 ? TOOLS
    : !(known & WELL) && grown.some((e) => e.body!.homeY !== undefined && !waterNear(grid, e.body!.home! + 8, e.body!.homeY)) ? WELL
    : !(known & COATS) && people.some((e) => (e.body!.cold ?? 0) > 50) ? COATS
    : !(known & PLOUGH) && storeOf(grid).field ? PLOUGH
    : !(known & CART) && known & TOOLS && built >= 80 ? CART
    : 0;
  if (!problem) return;
  thinker.ponder = (thinker.ponder ?? 0) + (thinker.trait === 'curious' ? 60 : 30) * (has(storeOf(grid), 'writing') ? 2 : 1) * (has(storeOf(grid), 'paper') ? 1.25 : 1) * (has(storeOf(grid), 'printing') ? 1.25 : 1) * (storeOf(grid).works?.some((w) => w.kind === 'school' && w.done >= 1) ? 1.5 : 1);
  if (thinker.ponder < PONDER) return;
  thinker.ponder = 0;
  thinker.knows = (thinker.knows ?? 0) | problem;
  thinker.idea = BRIGHT;
  thinker.thought = true;
}

/** Raise one row of a well: a basin over its own spring, two posts and a little roof. */
export function wellRow(grid: Grid, x: number, floor: number, n: number, mat: number, rng: XorShift32): void {
  const put = (dx: number, dy: number, part: number): void => {
    const wx = x + dx;
    const wy = floor - 1 - dy;
    if (!grid.inBounds(wx, wy)) return;
    grid.setCell(wx, wy, mat as MatId, rng);
    grid.seed[wy * grid.width + wx] = part;
    grid.wakeCell(wx, wy);
  };
  if (n === 0 && grid.inBounds(x + 2, floor)) {
    // paved, so nothing takes root in the basin
    for (let dx = 0; dx <= 5; dx++) if (grid.inBounds(x + dx, floor)) grid.setCell(x + dx, floor, MAT.STONE, rng);
  }
  if (n < 3) {
    // nothing growing inside the basin
    for (let dx = 1; dx < 5; dx++) {
      const cx = x + dx;
      const cy = floor - 1 - n;
      if (grid.inBounds(cx, cy) && grid.type[cy * grid.width + cx] !== MAT.WATER) grid.setCell(cx, cy, MAT.EMPTY, rng);
    }
    put(0, n, PART.BEAM);
    put(5, n, PART.BEAM);
    // the spring is opened only once the basin is walled, or it floods the street
    if (n === 2 && grid.inBounds(x + 2, floor)) grid.data[floor * grid.width + x + 2] = WELL_SPRING;
  } else if (n < WELL_ROWS - 1) {
    put(0, n, PART.BEAM);
    put(5, n, PART.BEAM);
  } else {
    for (let dx = -1; dx <= 6; dx++) put(dx, n, PART.ROOF);
  }
}
