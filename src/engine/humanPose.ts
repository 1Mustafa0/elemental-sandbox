import { XorShift32 } from './rng';
import { BodyState, Entity, MAT } from '../types/sandbox';
import { Grid } from './grid';
import { MAT_STATE, STATE_POWDER, STATE_SOLID } from './materialsTable';
import { isDoorway, isPassablePlant } from './humanLife';
import { BODY_SUBSTEPS, HUMAN_WALK_SPEED } from './tuning';

/**
 * How a person who is on their feet stands and walks: a drawn walk cycle with planted feet
 * and bending knees. Falling, being thrown, swimming and dying are left to the ragdoll physics.
 */

const STRIDE = 1.5;
const THIGH = 2.6;
const SHIN = 2.45;
/** Pelvis sits this far above the centre of the ground cell. */
const STAND = 6;
/** Highest ledge that can simply be stepped onto. */
const MAX_STEP_UP = 4;
const MAX_STEP_DOWN = 7;
/** Out of a pool people haul themselves up further than they would step. */
const MAX_CLIMB_OUT = 8;

interface Axes {
  ux: number;
  uy: number;
  rx: number;
  ry: number;
}

function solid(grid: Grid, x: number, y: number): boolean {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (!grid.inBounds(ix, iy)) return true;
  const i = iy * grid.width + ix;
  const id = grid.type[i];
  if (isDoorway(grid, i)) return false;
  if (id === MAT.EMPTY || id === MAT.SILK_WEB || isPassablePlant(id) || (id === MAT.SLIDING_DOOR && grid.data[i] === 1)) return false;
  return MAT_STATE[id] === STATE_SOLID || MAT_STATE[id] === STATE_POWDER;
}

/** Height (along "up") of the ground under (x, y), looking from a little above down to `reach` below. */
function groundAt(grid: Grid, x: number, y: number, a: Axes, from: number, reach: number): number | null {
  for (let d = from; d >= -reach; d--) {
    if (!solid(grid, x + a.ux * d, y + a.uy * d)) continue;
    // started inside the ground: climb to its surface
    let top = d;
    while (top === d && top < from + 8 && solid(grid, x + a.ux * (top + 1), y + a.uy * (top + 1))) {
      top++;
      d++;
    }
    return Math.round(x + a.ux * top) * a.ux + Math.round(y + a.uy * top) * a.uy;
  }
  return null;
}

/** Heaped stuff a person can dig their way through with hands and shovel. Seams of coal are left alone. */
const LOOSE: ReadonlySet<number> = new Set([MAT.ASH, MAT.SAND, MAT.GRAVEL, MAT.SOIL, MAT.WET_SOIL, MAT.SNOW, MAT.SALT, MAT.SAWDUST]);

/**
 * Scoops one cell of a heap that stands in the way (or has buried the digger), from the top so
 * the rest slides down within reach. Returns false when there is nothing loose to move.
 */
function shovel(grid: Grid, rng: XorShift32, px: number, py: number, here: number, a: Axes, dir: number, act: boolean, top = 10, bottom = 1): boolean {
  const base = px * a.ux + py * a.uy;
  for (let u = top; u >= bottom; u--) {
    for (let r = -1; r <= 3; r++) {
      const d = here + u - base;
      const x = Math.round(px + a.rx * dir * r + a.ux * d);
      const y = Math.round(py + a.ry * dir * r + a.uy * d);
      if (!grid.inBounds(x, y) || !LOOSE.has(grid.type[y * grid.width + x])) continue;
      if (act) {
        grid.setCell(x, y, MAT.EMPTY, rng);
        grid.wakeCell(x, y);
      }
      return true;
    }
  }
  return false;
}

/**
 * Places the body for one tick of standing or walking. Returns false when the person has no
 * footing, so physics should take over.
 */
export function poseHuman(ent: Entity, b: BodyState, grid: Grid, a: Axes, pace: number, rng: XorShift32): boolean {
  const pts = b.pts;
  const pelvis = pts[2];
  // bent or lying hips say nothing about where the ground is, so the stance is kept apart
  const fresh = b.rise === undefined || b.ax === undefined;
  let px = fresh ? pelvis.x : b.ax!;
  let py = fresh ? pelvis.y : b.ay!;
  const along = (x: number, y: number) => x * a.rx + y * a.ry;
  const up = (x: number, y: number) => x * a.ux + y * a.uy;

  const here = groundAt(grid, px, py, a, -2, 9);
  if (here === null) return false;
  const height = up(px, py);
  // still in the air above it (someone already on their feet climbs down a low edge)
  if (height - here > STAND + (fresh ? 2 : MAX_STEP_DOWN)) return false;

  // walk on unless something too tall is in the way
  let dir = ent.dir >= 0 ? 1 : -1;
  let speed = HUMAN_WALK_SPEED * pace;
  let digging = false;
  // chest deep in a heap: dig out before anything else
  if (solid(grid, px + a.ux * (here + 8 - height), py + a.uy * (here + 8 - height))) {
    digging = shovel(grid, rng, px, py, here, a, dir, ent.timer % 2 === 0);
    if (digging) speed = 0;
  }
  // stranded on top of a heap, above street level: dig it down from under their feet
  if (!digging && (b.stuck ?? 0) > 40 && b.homeY !== undefined && Math.round(py) + STAND + 3 < b.homeY) {
    digging = shovel(grid, rng, px, py, here, a, dir, ent.timer % 2 === 0, 0, -3);
    if (digging) speed = 0;
  }
  if (speed > 0) {
    const ax = px + a.rx * dir * 2;
    const ay = py + a.ry * dir * 2;
    const ahead = groundAt(grid, ax, ay, a, 0, 9);
    const headroom = !solid(grid, ax + a.ux * 2, ay + a.uy * 2);
    const wading = b.submerged > 0;
    if (ahead !== null && (ahead - here > (wading ? MAX_CLIMB_OUT : MAX_STEP_UP) || !headroom)) {
      // a heap is dug through; a wall is turned away from
      digging = shovel(grid, rng, px, py, here, a, dir, ent.timer % 2 === 0);
      if (!digging) ent.dir = dir = -dir;
      speed = 0;
    }
  }

  // the body rises and sinks over steps instead of jumping
  let lift = here + STAND - height;
  lift = Math.max(-0.45, Math.min(0.45, lift));
  px += a.rx * dir * speed + a.ux * lift;
  py += a.ry * dir * speed + a.uy * lift;

  b.ax = px;
  b.ay = py;
  const moving = speed > 0;
  // a run is a longer, higher, bouncing step with the arms pumping
  const sprint = speed > HUMAN_WALK_SPEED * 1.4;
  b.gait = (b.gait ?? (ent.id * 0.37) % 1) + speed / (STRIDE * 4);
  b.rise = Math.min(0.65, (b.rise ?? 0.1) + 0.025);
  const k = b.rise;

  const R = along(px, py);
  const U = up(px, py) + (moving ? Math.abs(Math.sin(b.gait * Math.PI * 2)) * (sprint ? 0.6 : 0.25) - 0.1 : 0);
  // targets are built in (forward, up) and turned back into world cells
  const wx = (r: number, u: number) => r * a.rx + u * a.ux;
  const wy = (r: number, u: number) => r * a.ry + u * a.uy;
  const put = (n: number, r: number, u: number) => {
    const p = pts[n];
    p.x += (wx(r, u) - p.x) * k;
    p.y += (wy(r, u) - p.y) * k;
    p.px = p.x - (a.rx * dir * speed) / BODY_SUBSTEPS;
    p.py = p.y - (a.ry * dir * speed) / BODY_SUBSTEPS;
    p.gt = 0;
  };

  if (digging) b.act = 'work';
  if ((b.act === 'sleep' || b.act === 'roll') && !moving) {
    // stretched out on the ground
    const g = here + 1.2;
    // rolling: rock to and fro along the ground to smother the flames
    const roll = b.act === 'roll' ? Math.sin(ent.timer * 0.4) * 1.6 : 0;
    const at = (n: number, r: number, u: number) => put(n, R + dir * r + roll, g + u + Math.abs(roll) * 0.15);
    at(2, 0, 0);
    at(11, -0.3, 0);
    at(12, 0.3, 0);
    at(1, 3.3, 0.1);
    at(0, 4.9, 0.4);
    at(3, 2, -0.1);
    at(4, 0.6, -0.1);
    at(5, 2.2, 0.3);
    at(6, 1, 0.1);
    at(7, -2.5, 0.3);
    at(9, -2.5, -0.1);
    at(8, -4.9, 0);
    at(10, -4.8, -0.1);
    b.groundTimer = 0;
    return true;
  }
  const reaching = b.act === 'reach' && !moving;
  const crouch = (b.act === 'work' || reaching) && !moving ? 1 : 0;
  // bending to a task, the hands move
  const busy = crouch ? Math.sin(ent.timer * 0.35) * 0.45 : 0;
  const lean = dir * (crouch ? 2.1 : (sprint ? 1.4 : Math.min(0.7, speed * 1.1)));
  const hipU = U - crouch * 1.7;
  const neckR = R + lean;
  const neckU = hipU + 3.35 - crouch * 0.7;
  put(2, R, hipU);
  put(11, R - 0.45, hipU);
  put(12, R + 0.45, hipU);
  put(1, neckR, neckU);
  put(0, neckR + dir * 0.2, neckU + 1.6);

  const reachOf: number[] = [];
  for (let leg = 0; leg < 2; leg++) {
    const hipR = R + (leg === 0 ? -0.45 : 0.45);
    let rel = leg === 0 ? -0.6 : 0.6;
    let step = 0;
    if (moving) {
      const c = (b.gait + leg * 0.5) % 1;
      if (c < 0.5) rel = dir * STRIDE * (1 - 4 * c); // planted: stays put while the body passes over it
      else {
        rel = dir * STRIDE * (-1 + 4 * (c - 0.5));
        step = Math.sin((c - 0.5) * Math.PI * 2) * (sprint ? 2.2 : 1.1);
      }
    }
    reachOf.push(rel);
    const footR = R + rel;
    const under = groundAt(grid, wx(footR, U), wy(footR, U), a, -1, 9);
    const footU = Math.max(U - (THIGH + SHIN) + 0.05, (under !== null ? under + 1 : U - 5) + step);
    // knee from the two leg lengths, always bending forwards
    let dr = footR - hipR;
    let du = footU - hipU;
    const d = Math.max(0.4, Math.min(THIGH + SHIN - 0.01, Math.hypot(dr, du)));
    const n = Math.hypot(dr, du) || 1;
    dr /= n;
    du /= n;
    const t = (THIGH * THIGH - SHIN * SHIN + d * d) / (2 * d);
    const bend = Math.sqrt(Math.max(0, THIGH * THIGH - t * t));
    put(leg === 0 ? 7 : 9, hipR + dr * t - du * bend * dir, hipU + du * t + dr * bend * dir);
    put(leg === 0 ? 8 : 10, footR, footU);
  }

  // arms hang and swing against the opposite leg
  for (let arm = 0; arm < 2; arm++) {
    const side = arm === 0 ? -0.35 : 0.35;
    const swing = moving ? reachOf[1 - arm] * 0.75 : side;
    if (reaching) {
      // both arms out and down towards the person in the water
      put(arm === 0 ? 3 : 5, neckR + dir * 1.7, neckU - 0.9);
      put(arm === 0 ? 4 : 6, neckR + dir * 3.4, neckU - 1.8 - arm * 0.4);
    } else if (b.act === 'cheer' && !moving) {
      // both hands in the air, waving
      const wave = Math.sin(ent.timer * 0.3 + ent.id + arm * 2) * 0.8;
      const out = arm === 0 ? -1 : 1;
      put(arm === 0 ? 3 : 5, neckR + out * 1.4, neckU + 0.4);
      put(arm === 0 ? 4 : 6, neckR + out * 2 + wave, neckU + 2.4);
    } else if (b.act === 'talk' && !moving && arm === 0) {
      // a hand moves as they talk
      const wave = Math.sin(ent.timer * 0.12 + ent.id) * 0.8;
      put(3, neckR + dir * 0.9, neckU - 1.5);
      put(4, neckR + dir * (2.1 + wave * 0.4), neckU - 1 + wave);
    } else if (crouch) {
      const h = arm === 0 ? busy : -busy;
      put(arm === 0 ? 3 : 5, neckR + dir * 0.7, neckU - 1.7);
      put(arm === 0 ? 4 : 6, neckR + dir * (1.6 + h), neckU - 3.1 - h);
    } else if (sprint) {
      // elbows bent, fists driving forwards and back
      put(arm === 0 ? 3 : 5, neckR + swing * 0.7 - dir * 0.8, neckU - 1.4);
      put(arm === 0 ? 4 : 6, neckR + swing * 1.2 + dir * 0.6, neckU - 1.9 + Math.abs(swing) * 0.2);
    } else {
      put(arm === 0 ? 3 : 5, neckR + swing * 0.4 - dir * 0.25, neckU - 1.9);
      put(arm === 0 ? 4 : 6, neckR + swing, neckU - 3.5);
    }
  }
  b.groundTimer = 0;
  return true;
}
