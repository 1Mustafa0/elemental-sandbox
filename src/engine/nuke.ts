import { MAT } from '../types/sandbox';
import type { Grid } from './grid';
import type { XorShift32 } from './rng';
import { MAT_STATE, STATE_GAS, STATE_LIQUID, STATE_POWDER, STATE_EMPTY } from './materialsTable';

/** Uranium cells needed close together before a detonation is a nuclear one. */
export const NUKE_MIN_MASS = 30;
const MASS_REACH = 12;
/** The front crosses this many cells per tick, so the blast is seen travelling. */
const FRONT_SPEED = 5;
/** Beyond the fireball the shockwave still throws loose things and shatters glass. */
const SHOCK_REACH = 1.4;

export interface NukeBlast {
  x: number;
  y: number;
  radius: number;
  front: number;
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
  return { x, y, radius: Math.min(90, Math.round(34 + Math.sqrt(mass) * 3)), front: 0 };
}

/** Moves the blast front outwards once; returns false when it has finished. */
export function advanceNuke(grid: Grid, rng: XorShift32, blast: NukeBlast): boolean {
  const { x: cx, y: cy, radius } = blast;
  const w = grid.width;
  const inner = blast.front;
  const reach = Math.round(radius * SHOCK_REACH);
  const outer = Math.min(reach, inner + FRONT_SPEED);
  blast.front = outer;

  for (let y = Math.max(0, cy - outer); y <= Math.min(grid.height - 1, cy + outer); y++) {
    for (let x = Math.max(0, cx - outer); x <= Math.min(w - 1, cx + outer); x++) {
      const d = Math.hypot(x - cx, y - cy);
      // the first step also takes the centre cell
      if (d > outer || (inner > 0 && d <= inner)) continue;
      const i = y * w + x;
      const id = grid.type[i];
      if (id === MAT.INDESTRUCTIBLE) continue;
      const t = d / radius;
      if (t <= 1) {
        // ragged rim: some cells at the edge of the fireball survive, scorched
        if (t > 0.85 && rng.chance((t - 0.85) * 4)) {
          if (id !== MAT.EMPTY) grid.addHeatC(i, 900);
        } else if (t < 0.45) {
          if (rng.chance(0.2)) grid.setCell(x, y, MAT.BLUE_FIRE, rng, 2500);
          else grid.eraseCell(x, y);
        } else {
          const roll = rng.nextFloat();
          if (roll < 0.22) grid.setCell(x, y, MAT.FIRE, rng, 1500);
          else if (roll < 0.34) grid.setCell(x, y, MAT.SMOKE, rng, 500);
          else if (roll < 0.37 && MAT_STATE[id] !== STATE_EMPTY && MAT_STATE[id] !== STATE_GAS) grid.setCell(x, y, MAT.LAVA, rng, 1600);
          else grid.eraseCell(x, y);
        }
        grid.wakeCell(x, y);
        continue;
      }
      const s = MAT_STATE[id];
      if (id === MAT.GLASS || id === MAT.ICE) {
        grid.eraseCell(x, y);
        grid.wakeCell(x, y);
      } else if ((s === STATE_POWDER || s === STATE_LIQUID) && rng.chance(0.45)) {
        const push = 3 + rng.nextInt(10);
        const tx = Math.round(x + ((x - cx) / d) * push);
        const ty = Math.round(y + ((y - cy) / d) * push - rng.nextInt(5));
        if (grid.inBounds(tx, ty) && grid.type[ty * w + tx] === MAT.EMPTY) {
          grid.swapCellsXY(x, y, i, tx, ty, ty * w + tx);
          grid.wakeCell(tx, ty);
        }
        grid.wakeCell(x, y);
      }
    }
  }
  return outer < reach;
}

/** The mushroom cloud left rising over ground zero. */
export function raiseCloud(grid: Grid, rng: XorShift32, blast: NukeBlast): void {
  const { x: cx, y: cy, radius } = blast;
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
