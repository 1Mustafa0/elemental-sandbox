import { MAT } from '../types/sandbox';
import type { Grid } from './grid';
import type { XorShift32 } from './rng';
import { MAT_STATE, STATE_GAS, STATE_EMPTY } from './materialsTable';

/** Uranium cells needed close together before a detonation is a nuclear one. */
export const NUKE_MIN_MASS = 30;
const MASS_REACH = 12;
/** The front crosses this many cells per tick, so the blast is seen travelling. */
const FRONT_SPEED = 5;
/** How long the wreckage keeps burning after the front has passed. */
const BURN_TICKS = 420;

export interface NukeBlast {
  x: number;
  y: number;
  radius: number;
  front: number;
  /** Ticks of firestorm left once the front is done. */
  burn: number;
}

/** A new blast sized by the uranium around (x, y), or null when the mass is too small. */
export function armNuke(grid: Grid, x: number, y: number): NukeBlast | null {
  let mass = 0;
  for (let dy = -MASS_REACH; dy <= MASS_REACH; dy++) {
    for (let dx = -MASS_REACH; dx <= MASS_REACH; dx++) {
      if (grid.inBounds(x + dx, y + dy) && grid.type[(y + dy) * grid.width + x + dx] === MAT.URANIUM) mass++;
    }
  }
  if (mass < NUKE_MIN_MASS) return null;
  // the fireball reaches the farthest corner: nothing in the world is out of range
  const radius = Math.ceil(Math.hypot(Math.max(x, grid.width - x), Math.max(y, grid.height - y)));
  return { x, y, radius, front: 0, burn: BURN_TICKS };
}

/** Moves the blast front outwards once; returns false when it has covered the world. */
export function advanceNuke(grid: Grid, rng: XorShift32, blast: NukeBlast): boolean {
  const { x: cx, y: cy, radius } = blast;
  const w = grid.width;
  const inner = blast.front;
  const outer = Math.min(radius, inner + FRONT_SPEED);
  blast.front = outer;

  for (let y = Math.max(0, cy - outer); y <= Math.min(grid.height - 1, cy + outer); y++) {
    for (let x = Math.max(0, cx - outer); x <= Math.min(w - 1, cx + outer); x++) {
      const d = Math.hypot(x - cx, y - cy);
      // the first step also takes the centre cell
      if (d > outer || (inner > 0 && d <= inner)) continue;
      const id = grid.type[y * w + x];
      if (id === MAT.INDESTRUCTIBLE) continue;
      const roll = rng.nextFloat();
      const matter = MAT_STATE[id] !== STATE_EMPTY && MAT_STATE[id] !== STATE_GAS;
      if (roll < 0.26) grid.setCell(x, y, MAT.FIRE, rng, 1500);
      else if (roll < 0.3 && d < radius * 0.4) grid.setCell(x, y, MAT.BLUE_FIRE, rng, 2500);
      else if (roll < 0.42) grid.setCell(x, y, MAT.SMOKE, rng, 500);
      // part of whatever stood here rains down as molten rubble
      else if (roll < 0.52 && matter) grid.setCell(x, y, MAT.LAVA, rng, 1600);
      else grid.eraseCell(x, y);
      grid.wakeCell(x, y);
    }
  }
  return outer < radius;
}

/** Fires keep breaking out over the wreckage, fewer and fewer as it burns out. */
export function burnWreckage(grid: Grid, rng: XorShift32, blast: NukeBlast): boolean {
  blast.burn--;
  const w = grid.width;
  const tries = Math.ceil((w * blast.burn) / BURN_TICKS / 2);
  for (let k = 0; k < tries; k++) {
    const x = rng.nextInt(w);
    // drop down the column to the first surface and set it alight
    for (let y = 1; y < grid.height; y++) {
      const at = grid.type[y * w + x];
      if (y < grid.height - 1 && (at === MAT.EMPTY || MAT_STATE[at] === STATE_GAS)) continue;
      const above = y - 1 - rng.nextInt(3);
      if (grid.inBounds(x, above) && grid.type[above * w + x] === MAT.EMPTY) {
        grid.setCell(x, above, rng.chance(0.8) ? MAT.FIRE : MAT.SMOKE, rng, 900);
        grid.wakeCell(x, above);
      }
      break;
    }
  }
  return blast.burn > 0;
}

/** The mushroom cloud left rising over ground zero. */
export function raiseCloud(grid: Grid, rng: XorShift32, blast: NukeBlast): void {
  const { x: cx, y: cy } = blast;
  const radius = Math.min(80, blast.radius);
  const blob = (bx: number, by: number, rx: number, ry: number, fire: number) => {
    for (let dy = -ry; dy <= ry; dy++) {
      for (let dx = -rx; dx <= rx; dx++) {
        const x = bx + dx;
        const y = by + dy;
        if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) > 1 || !grid.inBounds(x, y)) continue;
        if (grid.type[y * grid.width + x] !== MAT.EMPTY || !rng.chance(0.7)) continue;
        grid.setCell(x, y, rng.chance(fire) ? MAT.FIRE : MAT.SMOKE, rng, 600);
        grid.wakeCell(x, y);
      }
    }
  };
  const top = Math.max(Math.round(radius * 0.25), cy - Math.round(radius * 0.8));
  blob(cx, Math.round((cy + top) / 2), Math.max(3, Math.round(radius * 0.13)), Math.max(3, Math.round((cy - top) / 2)), 0.15);
  blob(cx, top, Math.round(radius * 0.55), Math.max(4, Math.round(radius * 0.22)), 0.2);
}
