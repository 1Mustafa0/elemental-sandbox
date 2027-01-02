import { isMolten, isPlague } from './materialsTable';
import { BodyLink, BodyPoint, BodyState, Entity, MAT } from '../types/sandbox';
import { Grid } from './grid';
import {
  MAT_DENSITY,
  MAT_STATE,
  STATE_LIQUID,
  STATE_POWDER,
  STATE_SOLID,
  heatQToCelsius,
} from './materialsTable';
import { XorShift32 } from './rng';
import { isSwimming, resetFall, thinkHuman } from './humanMind';
import { endSwim, swimStep } from './humanSwim';
import { ropeStep } from './ropeRescue';
import { lookAfterOthers } from './humanSocial';
import { poseHuman } from './humanPose';
import { isDoorway } from './humanLife';
import {
  BODY_AIR_DAMP,
  CELL_FLAG_DISABLED,
  BODY_DMG_ACID,
  BODY_DMG_FIRE,
  BODY_DMG_HOT_PER_100C,
  BODY_DMG_LAVA,
  BODY_HEALTH,
  BODY_HOT_START_C,
  BODY_ICE_FRICTION_MULT,
  BODY_ITERATIONS,
  BODY_LIQUID_DAMP,
  BODY_MAX_STEP,
  BODY_RESTITUTION,
  BODY_SUBSTEPS,
  CRATE_DENSITY,
  ENTITY_MAX_SPEED,
  GRAVITY_ACCEL_ENTITY,
  HUMAN_DENSITY,
  HUMAN_STAND_HEIGHT,
  HUMAN_STRIDE,
  HUMAN_SWING_TICKS,
  HUMAN_WALK_SPEED,
} from './tuning';

/**
 * Verlet rigid bodies: points + distance-range constraints.
 * - humanoid (11 points, knee/elbow/spine limits, standing + walking muscles)
 * - crate (3x3 lattice)
 * Everything is plain JSON data (save/load safe). Stepping allocates nothing.
 */

// Humanoid point indices
export const H_HEAD = 0;
export const H_NECK = 1;
export const H_PELVIS = 2;
export const H_L_ELBOW = 3;
export const H_L_HAND = 4;
export const H_R_ELBOW = 5;
export const H_R_HAND = 6;
export const H_L_KNEE = 7;
export const H_L_FOOT = 8;
export const H_R_KNEE = 9;
export const H_R_FOOT = 10;
export const H_L_HIP = 11;
export const H_R_HIP = 12;

/** Muscle gains (exported so the verification harness can sweep them). */
export const TUNE = {
  gravCancel: 0.72,
  liftGain: 0.1,
  balGain: 0.1,
  poseN: 0.2,
  poseH: 0.17,
  driveGain: 0.33,
  swingGain: 0.3,
  hipGain: 0.06,
  poseClamp: 1.4,
  poseReact: 0.4,
  getUp: 0.35,
};

const MAX_POINTS = 16;
const envDensity = new Float32Array(MAX_POINTS);
const envDamage = new Float32Array(MAX_POINTS);

export interface BodyStepHooks {
  toggleSwitchAt: (cx: number, cy: number, radius: number) => void;
  /** Everyone in the world, so people can warn and help each other. */
  entities?: Entity[];
}

function pt(x: number, y: number, w = 1, grip = 0.25): BodyPoint {
  return { x, y, px: x, py: y, w, grip };
}

function link(pts: BodyPoint[], a: number, b: number, k = 1, minF = 1, maxF = 1): BodyLink {
  const d = Math.hypot(pts[b].x - pts[a].x, pts[b].y - pts[a].y);
  return { a, b, min: d * minF, max: d * maxF, k };
}

/** gravityAngle in degrees; the figure is built standing against gravity. */
export function createHuman(x: number, y: number, gravityAngle: number, facing: number): BodyState {
  const f = facing >= 0 ? 1 : -1;
  const local: Array<[number, number, number, number]> = [
    // x, y (y down, pelvis centre at origin), inverse mass, grip
    [0.2 * f, -5.0, 1.2, 0.2], // head
    [0, -3.4, 1, 0.2], // neck / shoulders
    [0, 0, 0, 0.2], // pelvis (virtual: always the midpoint of the hips)
    [-0.9, -1.4, 1.1, 0.1], // l elbow
    [-1.1, 0.4, 1.1, 0.1], // l hand
    [0.9, -1.4, 1.1, 0.1], // r elbow
    [1.1, 0.4, 1.1, 0.1], // r hand
    [-0.5, 2.6, 0.9, 0.2], // l knee
    [-0.8, 5.0, 0.9, 0.6], // l foot
    [0.5, 2.6, 0.9, 0.2], // r knee
    [0.8, 5.0, 0.9, 0.6], // r foot
    [-0.7, 0, 0.7, 0.2], // l hip
    [0.7, 0, 0.7, 0.2], // r hip
  ];
  const rad = (gravityAngle * Math.PI) / 180;
  // local +y maps onto the gravity direction g = (-sin, cos); local +x onto (cos, sin)
  const gx = -Math.sin(rad);
  const gy = Math.cos(rad);
  const rx = Math.cos(rad);
  const ry = Math.sin(rad);
  const pts: BodyPoint[] = local.map(([lx, ly, w, grip]) =>
    pt(x + lx * rx + ly * gx, y + lx * ry + ly * gy, w, grip)
  );

  const links: BodyLink[] = [
    link(pts, H_HEAD, H_NECK),
    // torso is a rigid triangle (neck + both hips): this is what keeps the body upright
    link(pts, H_NECK, H_L_HIP),
    link(pts, H_NECK, H_R_HIP),
    link(pts, H_L_HIP, H_R_HIP),
    link(pts, H_HEAD, H_L_HIP, 1, 0.97, 1.0),
    link(pts, H_HEAD, H_R_HIP, 1, 0.97, 1.0),
    // arms
    link(pts, H_NECK, H_L_ELBOW),
    link(pts, H_L_ELBOW, H_L_HAND),
    link(pts, H_NECK, H_R_ELBOW),
    link(pts, H_R_ELBOW, H_R_HAND),
    // legs
    link(pts, H_L_HIP, H_L_KNEE),
    link(pts, H_L_KNEE, H_L_FOOT),
    link(pts, H_R_HIP, H_R_KNEE),
    link(pts, H_R_KNEE, H_R_FOOT),
    // knee limits: legs can fold but not hyper-extend
    link(pts, H_L_HIP, H_L_FOOT, 1, 0.5, 1.0),
    link(pts, H_R_HIP, H_R_FOOT, 1, 0.5, 1.0),
    // elbow limits
    link(pts, H_NECK, H_L_HAND, 0.9, 0.35, 1.0),
    link(pts, H_NECK, H_R_HAND, 0.9, 0.35, 1.0),
    // leg spread / self collision
    { a: H_L_FOOT, b: H_R_FOOT, min: 1.0, max: 4.5, k: 0.8 },
    { a: H_L_KNEE, b: H_R_KNEE, min: 0.9, max: 3.0, k: 0.8 },
    { a: H_NECK, b: H_L_KNEE, min: 2.2, max: 99, k: 0.5 },
    { a: H_NECK, b: H_R_KNEE, min: 2.2, max: 99, k: 0.5 },
  ];
  return {
    kind: 'human',
    pts,
    links,
    density: HUMAN_DENSITY,
    health: BODY_HEALTH,
    alive: true,
    groundTimer: 99,
    swing: 0,
    swingT: 0,
    burn: 0,
    hop: 0,
    submerged: 0,
  };
}

export function createCrate(x: number, y: number, gravityAngle: number): BodyState {
  const half = 3.0;
  const rad = (gravityAngle * Math.PI) / 180;
  const gx = -Math.sin(rad);
  const gy = Math.cos(rad);
  const rx = Math.cos(rad);
  const ry = Math.sin(rad);
  const pts: BodyPoint[] = [];
  for (let r = 0; r < 3; r++) {
    for (let col = 0; col < 3; col++) {
      const lx = (col - 1) * half;
      const ly = (r - 1) * half;
      pts.push(pt(x + lx * rx + ly * gx, y + lx * ry + ly * gy, 1, 0.35));
    }
  }
  const links: BodyLink[] = [];
  for (let r = 0; r < 3; r++) {
    for (let col = 0; col < 3; col++) {
      const i = r * 3 + col;
      if (col < 2) links.push(link(pts, i, i + 1));
      if (r < 2) links.push(link(pts, i, i + 3));
      if (col < 2 && r < 2) {
        links.push(link(pts, i, i + 4));
        links.push(link(pts, i + 1, i + 3));
      }
    }
  }
  return {
    kind: 'crate',
    pts,
    links,
    density: CRATE_DENSITY,
    health: BODY_HEALTH,
    alive: true,
    groundTimer: 99,
    swing: 0,
    swingT: 0,
    burn: 0,
    hop: 0,
    submerged: 0,
  };
}

export function cloneEntity(e: Entity): Entity {
  const copy: Entity = { ...e };
  if (e.body) {
    copy.body = JSON.parse(JSON.stringify(e.body)) as BodyState;
  }
  return copy;
}

export function bodyCentroid(b: BodyState, out: { x: number; y: number }): void {
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < b.pts.length; i++) {
    sx += b.pts[i].x;
    sy += b.pts[i].y;
  }
  out.x = sx / b.pts.length;
  out.y = sy / b.pts.length;
}

const tmpC = { x: 0, y: 0 };

export function translateBody(b: BodyState, dx: number, dy: number): void {
  for (let i = 0; i < b.pts.length; i++) {
    const p = b.pts[i];
    p.x += dx;
    p.y += dy;
    p.px += dx;
    p.py += dy;
  }
}

/** Adds an instantaneous velocity (cells per tick) to every point. */
export function impulseBody(b: BodyState, vx: number, vy: number): void {
  const k = 1 / BODY_SUBSTEPS;
  for (let i = 0; i < b.pts.length; i++) {
    b.pts[i].px -= vx * k;
    b.pts[i].py -= vy * k;
  }
}

function solidAt(grid: Grid, x: number, y: number): boolean {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= grid.width || iy >= grid.height) return true;
  const i = iy * grid.width + ix;
  const id = grid.type[i];
  if (id === MAT.EMPTY || id === MAT.SILK_WEB || isDoorway(grid, i)) return false;
  if (id === MAT.SLIDING_DOOR && grid.data[i] === 1) return false;
  const st = MAT_STATE[id];
  return st === STATE_SOLID || st === STATE_POWDER;
}

function cellId(grid: Grid, x: number, y: number): number {
  const ix = Math.max(0, Math.min(grid.width - 1, Math.round(x)));
  const iy = Math.max(0, Math.min(grid.height - 1, Math.round(y)));
  return grid.type[iy * grid.width + ix];
}

function ejectPoint(grid: Grid, p: BodyPoint, ux: number, uy: number): boolean {
  for (let r = 1; r <= 6; r++) {
    if (!solidAt(grid, p.x + ux * r, p.y + uy * r)) {
      p.x += ux * r;
      p.y += uy * r;
      p.px = p.x;
      p.py = p.y;
      return true;
    }
  }
  for (let r = 1; r <= 6; r++) {
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const nx = p.x + Math.cos(a) * r;
      const ny = p.y + Math.sin(a) * r;
      if (!solidAt(grid, nx, ny)) {
        p.x = p.px = nx;
        p.y = p.py = ny;
        return true;
      }
    }
  }
  return false;
}

/** Moves point from prev to pos along the segment, stopping at the first solid cell. Returns true on ground-like hit. */
function collidePoint(grid: Grid, p: BodyPoint, ux: number, uy: number): number {
  let dx = p.x - p.px;
  let dy = p.y - p.py;
  const dist = Math.hypot(dx, dy);

  if (solidAt(grid, p.px, p.py)) {
    ejectPoint(grid, p, ux, uy);
    return 0;
  }
  if (dist < 1e-5) return 0;

  const steps = Math.max(1, Math.ceil(dist / 0.4));
  const sx = dx / steps;
  const sy = dy / steps;
  let cx = p.px;
  let cy = p.py;
  let hit = false;
  let hx = 0;
  let hy = 0;
  for (let s = 0; s < steps; s++) {
    const nx = cx + sx;
    const ny = cy + sy;
    if (solidAt(grid, nx, ny)) {
      hit = true;
      hx = nx;
      hy = ny;
      break;
    }
    cx = nx;
    cy = ny;
  }
  if (!hit) return 0;

  // Surface normal from the occupancy of the neighbourhood around the blocked cell
  let nxs = 0;
  let nys = 0;
  for (let oy = -2; oy <= 2; oy++) {
    for (let ox = -2; ox <= 2; ox++) {
      if (ox === 0 && oy === 0) continue;
      if (solidAt(grid, hx + ox, hy + oy)) {
        const wgt = 1 / (ox * ox + oy * oy);
        nxs -= ox * wgt;
        nys -= oy * wgt;
      }
    }
  }
  let nl = Math.hypot(nxs, nys);
  if (nl < 1e-4) {
    nxs = -dx / dist;
    nys = -dy / dist;
    nl = 1;
  }
  const nx = nxs / nl;
  const ny = nys / nl;

  const vn = dx * nx + dy * ny;
  if (vn < 0) {
    dx -= (1 + BODY_RESTITUTION) * vn * nx;
    dy -= (1 + BODY_RESTITUTION) * vn * ny;
  }
  // tangential friction
  const tvx = dx - (dx * nx + dy * ny) * nx;
  const tvy = dy - (dx * nx + dy * ny) * ny;
  let grip = p.grip;
  const under = cellId(grid, hx, hy);
  if (under === MAT.ICE) grip *= BODY_ICE_FRICTION_MULT;
  const keep = 1 - Math.min(0.98, grip);
  dx = dx - tvx + tvx * keep;
  dy = dy - tvy + tvy * keep;

  p.x = cx;
  p.y = cy;
  p.px = cx - dx;
  p.py = cy - dy;

  // "ground" = normal opposes gravity ("up" = u)
  if (nx * ux + ny * uy > 0.45) {
    p.gt = 0;
    return 2;
  }
  return 1;
}

function solveLinks(b: BodyState, soft: number): void {
  const links = b.links;
  const pts = b.pts;
  for (let i = 0; i < links.length; i++) {
    const l = links[i];
    const a = pts[l.a];
    const c = pts[l.b];
    const dx = c.x - a.x;
    const dy = c.y - a.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-6) continue;
    let diff = 0;
    if (d < l.min) diff = (d - l.min) / d;
    else if (d > l.max) diff = (d - l.max) / d;
    else continue;
    const wsum = a.w + c.w;
    if (wsum === 0) continue;
    const k = l.k * soft;
    const corr = (diff * k) / wsum;
    a.x += dx * corr * a.w;
    a.y += dy * corr * a.w;
    c.x -= dx * corr * c.w;
    c.y -= dy * corr * c.w;
  }
}

function addVel(p: BodyPoint, ax: number, ay: number): void {
  // ax, ay in cells/tick^2 applied once per tick
  const k = 1 / BODY_SUBSTEPS;
  p.px -= ax * k;
  p.py -= ay * k;
}

function shift(p: BodyPoint, dx: number, dy: number): void {
  p.x += dx;
  p.y += dy;
  p.px += dx;
  p.py += dy;
}

function portalTeleport(grid: Grid, rng: XorShift32, b: BodyState, ent: Entity): boolean {
  const cx = Math.max(0, Math.min(grid.width - 1, Math.round(ent.x)));
  const cy = Math.max(0, Math.min(grid.height - 1, Math.round(ent.y)));
  const ci = cy * grid.width + cx;
  const id = grid.type[ci];
  if (ent.timer <= 25 || (grid.flags[ci] & CELL_FLAG_DISABLED) !== 0) return false;
  let dest = -1;
  if (id === MAT.PORTAL_A && grid.portalBCount > 0) dest = grid.portalBCells[rng.nextInt(grid.portalBCount)];
  else if (id === MAT.PORTAL_B && grid.portalACount > 0) dest = grid.portalACells[rng.nextInt(grid.portalACount)];
  if (dest < 0) return false;
  const tx = dest % grid.width;
  const ty = ((dest / grid.width) | 0) + 3;
  translateBody(b, tx - ent.x, ty - ent.y);
  ent.x = tx;
  ent.y = ty;
  ent.timer = 0;
  return true;
}

/**
 * Advances one body entity by one tick.
 * Returns false when the entity must be removed from the world.
 */
/** Lying across the bearer's shoulders: where each point sits relative to them (along, above). */
const CARRY: Array<[number, number]> = [
  [4.9, 0.4], [3.3, 0.1], [0, 0], [2, -0.6], [0.6, -0.8], [2.2, 0.3], [1, 0],
  [-2.5, 0.3], [-4.9, 0], [-2.5, -0.1], [-4.8, -0.1], [-0.3, 0], [0.3, 0],
];

/** Holds a body on its bearer. Returns false once the bearer has let go or fallen. */
function carried(ent: Entity, b: BodyState, entities: Entity[] | undefined): boolean {
  const by = entities?.find((e) => e.id === b.carriedBy)?.body;
  if (!by?.alive || by.funeral?.dead !== ent.id) {
    b.carriedBy = undefined;
    return false;
  }
  const hip = by.pts[2];
  b.pts.forEach((p, n) => {
    const [r, u] = CARRY[n] ?? [0, 0];
    p.x = p.px = hip.x + r;
    p.y = p.py = hip.y - 6.5 - u;
    p.gt = 0;
  });
  return true;
}

export function stepBodyEntity(
  ent: Entity,
  grid: Grid,
  rng: XorShift32,
  gravityAngle: number,
  hooks: BodyStepHooks
): boolean {
  const b = ent.body as BodyState;
  const pts = b.pts;
  if (b.buried) return false;
  if (b.carriedBy !== undefined && carried(ent, b, hooks.entities)) return true;
  const n = pts.length;

  const rad = (gravityAngle * Math.PI) / 180;
  const gdx = -Math.sin(rad);
  const gdy = Math.cos(rad);
  const ux = -gdx; // up
  const uy = -gdy;
  const rx = -uy; // right-hand axis
  const ry = ux;
  const g = GRAVITY_ACCEL_ENTITY;

  // held by the player's finger: follow the pointer, no physics
  if (ent.held) {
    bodyCentroid(b, tmpC);
    translateBody(b, ent.x - tmpC.x, ent.y - tmpC.y);
    resetFall(b);
    b.rise = undefined;
    return true;
  }

  // external impulses (explosions, throws) arrive on ent.vx / ent.vy
  if (ent.vx !== 0 || ent.vy !== 0) {
    let ivx = ent.vx;
    let ivy = ent.vy;
    const sp = Math.hypot(ivx, ivy);
    if (sp > ENTITY_MAX_SPEED) {
      ivx = (ivx / sp) * ENTITY_MAX_SPEED;
      ivy = (ivy / sp) * ENTITY_MAX_SPEED;
    }
    impulseBody(b, ivx, ivy);
    // a real shove knocks a person off their feet
    if (b.kind === 'human' && sp > 0.4) b.stun = Math.max(b.stun ?? 0, 30);
    ent.vx = 0;
    ent.vy = 0;
  }

  if (portalTeleport(grid, rng, b, ent)) {
    resetFall(b);
    b.rise = undefined;
    return true;
  }

  // ---- environment sampling (once per tick) ----
  let totalDmg = 0;
  let submerged = 0;
  let touchesFireLava = false;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const id = cellId(grid, p.x, p.y);
    const ix = Math.max(0, Math.min(grid.width - 1, Math.round(p.x)));
    const iy = Math.max(0, Math.min(grid.height - 1, Math.round(p.y)));
    const ci = iy * grid.width + ix;
    let dens = 0;
    let dmg = 0;
    if (MAT_STATE[id] === STATE_LIQUID) {
      dens = MAT_DENSITY[id];
      submerged++;
    }
    if (isPlague(id)) dmg += BODY_DMG_ACID;
    if (isMolten(id)) {
      dmg += BODY_DMG_LAVA;
      touchesFireLava = true;
    } else if (id === MAT.FIRE) {
      dmg += BODY_DMG_FIRE;
      touchesFireLava = true;
    } else if (id === MAT.ACID) {
      dmg += BODY_DMG_ACID;
    }
    const t = heatQToCelsius(grid.heat[ci]);
    if (t > BODY_HOT_START_C) dmg += ((t - BODY_HOT_START_C) / 100) * BODY_DMG_HOT_PER_100C;
    envDensity[i] = dens;
    envDamage[i] = dmg;
    totalDmg += dmg;
  }
  b.submerged = submerged;

  if (b.kind === 'crate') {
    if (touchesFireLava) {
      bodyCentroid(b, tmpC);
      const cx = Math.round(tmpC.x);
      const cy = Math.round(tmpC.y);
      if (grid.inBounds(cx, cy)) grid.setCell(cx, cy, MAT.FIRE, rng, 700);
      return false;
    }
  } else {
    b.health -= totalDmg / n;
    if (b.alive && b.health <= 0) b.alive = false;
    if (!b.alive && touchesFireLava) {
      b.burn++;
      if (b.burn > 50) {
        bodyCentroid(b, tmpC);
        const cx = Math.round(tmpC.x);
        const cy = Math.round(tmpC.y);
        if (grid.inBounds(cx, cy) && grid.type[cy * grid.width + cx] === MAT.EMPTY) {
          grid.setCell(cx, cy, MAT.FIRE, rng, 800);
        }
        return false;
      }
    }
  }

  // ---- forces (applied as velocity once per tick) ----
  const bodyDensity = b.density;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const dens = envDensity[i];
    const gFactor = dens > 0 ? 1 - dens / bodyDensity : 1;
    addVel(p, gdx * g * gFactor, gdy * g * gFactor);
    if (dens > 0) {
      // fluid drag (stronger in thick liquids)
      const k = dens > 20 ? 0.85 : 0.95;
      p.px = p.x - (p.x - p.px) * k;
      p.py = p.y - (p.y - p.py) * k;
    }
  }

  // conveyors under the body
  if (b.groundTimer < 3) {
    bodyCentroid(b, tmpC);
    const below = cellId(grid, tmpC.x, tmpC.y + 6);
    if (below === MAT.CONVEYOR_R) for (let i = 0; i < n; i++) addVel(pts[i], 0.05, 0);
    else if (below === MAT.CONVEYOR_L) for (let i = 0; i < n; i++) addVel(pts[i], -0.05, 0);
  }

  if (b.kind === 'human') syncPelvis(b);
  if (b.kind === 'human') {
    let pace = thinkHuman(ent, b, grid, rng, { ux, uy, rx, ry }, hooks.entities);
    const awake = ent.kind === 'walker' && b.alive && !b.stun;
    // on the end of a rope, nothing else moves them
    if (awake && uy < -0.9 && hooks.entities && ropeStep(ent, b, grid, hooks.entities)) {
      bodyCentroid(b, tmpC);
      ent.x = tmpC.x;
      ent.y = tmpC.y;
      ent.vx = 0;
      ent.vy = 0;
      return true;
    }
    // swimming is something a person does, under ordinary gravity
    if (awake && uy < -0.9 && swimStep(ent, b, grid)) {
      bodyCentroid(b, tmpC);
      ent.x = tmpC.x;
      ent.y = tmpC.y;
      ent.vx = 0;
      ent.vy = 0;
      b.rise = b.climb === undefined && b.swim ? undefined : b.rise;
      return true;
    }
    if (!awake) endSwim(b);
    else if (hooks.entities) pace = lookAfterOthers(ent, b, grid, hooks.entities, pace);
    // deep water was handled above, so in water that can be stood in they get to their feet
    const upright = awake && (uy < -0.9 || !isSwimming(b, grid));
    if (upright && poseHuman(ent, b, grid, { ux, uy, rx, ry }, pace, rng)) {
      const under = cellId(grid, pts[H_PELVIS].x - ux * 6, pts[H_PELVIS].y - uy * 6);
      const belt = under === MAT.CONVEYOR_R ? 0.2 : under === MAT.CONVEYOR_L ? -0.2 : 0;
      if (belt) {
        translateBody(b, belt, 0);
        b.ax! += belt;
      }
      if (ent.timer % 20 === 0) hooks.toggleSwitchAt(Math.round(pts[H_PELVIS].x), Math.round(pts[H_PELVIS].y), 3);
      bodyCentroid(b, tmpC);
      ent.x = tmpC.x;
      ent.y = tmpC.y;
      ent.vx = 0;
      ent.vy = 0;
      ent.glow += 0.08;
      return true;
    }
    b.rise = undefined;
    // walkers in mid-air or knocked down are pure ragdoll
    if (!b.stun && ent.kind !== 'walker') humanMuscles(b, ent, grid, hooks, ux, uy, rx, ry, submerged, pace);
  }

  for (let i = 0; i < n; i++) pts[i].gt = (pts[i].gt ?? 99) + 1;

  // ---- substeps ----
  let grounded = false;
  for (let s = 0; s < BODY_SUBSTEPS; s++) {
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const damp = envDensity[i] > 0 ? BODY_LIQUID_DAMP : BODY_AIR_DAMP;
      let vx = (p.x - p.px) * damp;
      let vy = (p.y - p.py) * damp;
      const sp = Math.hypot(vx, vy);
      if (sp > BODY_MAX_STEP) {
        vx = (vx / sp) * BODY_MAX_STEP;
        vy = (vy / sp) * BODY_MAX_STEP;
      }
      p.px = p.x;
      p.py = p.y;
      p.x += vx;
      p.y += vy;
    }
    const soft = b.alive || b.kind === 'crate' ? 1 : 0.85;
    for (let it = 0; it < BODY_ITERATIONS; it++) {
      solveLinks(b, soft);
      if ((it & 3) === 3) {
        for (let i = 0; i < n; i++) {
          const r = collidePoint(grid, pts[i], ux, uy);
          if (r === 2 && (b.kind === 'crate' || i === H_L_FOOT || i === H_R_FOOT || i === H_L_HIP || i === H_R_HIP)) grounded = true;
        }
      }
    }
  }
  if (b.kind === 'human') syncPelvis(b);
  if (grounded) b.groundTimer = 0;
  else if (b.groundTimer < 99) b.groundTimer++;

  // world bounds safety
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    if (!(p.x === p.x) || !(p.y === p.y)) {
      // NaN guard: reset to centroid of the world
      p.x = p.px = grid.width / 2;
      p.y = p.py = grid.height / 2;
    }
  }

  // crates fall asleep once they rest (removes micro-jitter)
  if (b.kind === 'crate' && b.groundTimer < 3) {
    let maxV = 0;
    for (let i = 0; i < n; i++) maxV = Math.max(maxV, Math.hypot(pts[i].x - pts[i].px, pts[i].y - pts[i].py));
    if (maxV < 0.03) {
      for (let i = 0; i < n; i++) {
        pts[i].px = pts[i].x;
        pts[i].py = pts[i].y;
      }
    }
  }

  // mirror to the entity record (picking, explosions, portals, save, hash)
  bodyCentroid(b, tmpC);
  ent.x = tmpC.x;
  ent.y = tmpC.y;
  ent.vx = 0;
  ent.vy = 0;
  ent.glow += 0.08;
  if (b.kind === 'crate') {
    ent.angle = Math.atan2(pts[2].y - pts[0].y, pts[2].x - pts[0].x);
  }
  return true;
}

function syncPelvis(b: BodyState): void {
  const pl = b.pts[H_PELVIS];
  const lh = b.pts[H_L_HIP];
  const rh = b.pts[H_R_HIP];
  pl.x = (lh.x + rh.x) * 0.5;
  pl.y = (lh.y + rh.y) * 0.5;
  pl.px = (lh.px + rh.px) * 0.5;
  pl.py = (lh.py + rh.py) * 0.5;
}

function addPelvis(b: BodyState, ax: number, ay: number): void {
  addVel(b.pts[H_L_HIP], ax, ay);
  addVel(b.pts[H_R_HIP], ax, ay);
}

function humanMuscles(
  b: BodyState,
  ent: Entity,
  grid: Grid,
  hooks: BodyStepHooks,
  ux: number,
  uy: number,
  rx: number,
  ry: number,
  submerged: number,
  pace: number
): void {
  const pts = b.pts;
  const head = pts[H_HEAD];
  const neck = pts[H_NECK];
  const pelvis = pts[H_PELVIS];
  const lFoot = pts[H_L_FOOT];
  const rFoot = pts[H_R_FOOT];

  // Dead / limp: grip so the corpse does not slide forever
  if (!b.alive) {
    for (let i = 0; i < pts.length; i++) pts[i].grip = 0.3;
    return;
  }
  const swimming = submerged > pts.length / 2;
  const grounded = b.groundTimer < 3;

  if (!grounded) {
    for (let i = 0; i < pts.length; i++) pts[i].grip = 0.15;
    // flail slightly in the air so falls feel alive, not rigid
    return;
  }
  void swimming;

  // ---- stance: the legs carry the upper body (cancel gravity on it) and hold standing height ----
  const gUp = GRAVITY_ACCEL_ENTITY * TUNE.gravCancel;
  for (let i = 0; i < pts.length; i++) {
    if (i === H_L_FOOT || i === H_R_FOOT || envDensity[i] > 0) continue;
    addVel(pts[i], ux * gUp, uy * gUp);
  }
  const feetX = (lFoot.x + rFoot.x) * 0.5;
  const feetY = (lFoot.y + rFoot.y) * 0.5;
  const walker = ent.kind === 'walker' && pace > 0;
  let stF = b.swing === 0 ? rFoot : lFoot;
  const otherF = stF === rFoot ? lFoot : rFoot;
  // the foot that really carries the weight is the one that touched ground most recently
  if ((stF.gt ?? 99) > 3 && (otherF.gt ?? 99) < (stF.gt ?? 99)) stF = otherF;
  const supX = walker ? stF.x : feetX;
  const supY = walker ? stF.y : feetY;
  const h = (pelvis.x - supX) * ux + (pelvis.y - supY) * uy;
  let lift = (HUMAN_STAND_HEIGHT - h) * TUNE.liftGain;
  lift = Math.max(-0.08, Math.min(0.25, lift));
  addPelvis(b, ux * lift, uy * lift);
  addVel(neck, ux * lift * 0.8, uy * lift * 0.8);
  addVel(head, ux * lift * 0.6, uy * lift * 0.6);
  addVel(lFoot, -ux * lift * 0.5, -uy * lift * 0.5);
  addVel(rFoot, -ux * lift * 0.5, -uy * lift * 0.5);

  // ---- balance: keep the pelvis over the support point ----
  const bErr = (supX - pelvis.x) * rx + (supY - pelvis.y) * ry;
  const bdv = Math.max(-0.06, Math.min(0.06, bErr * TUNE.balGain));
  addPelvis(b, rx * bdv, ry * bdv);
  addVel(neck, rx * bdv * 0.8, ry * bdv * 0.8);
  addVel(head, rx * bdv * 0.6, ry * bdv * 0.6);
  if (!walker) {
    // idle: feet settle to hip width under the pelvis
    for (let f = 0; f < 2; f++) {
      const foot = f === 0 ? lFoot : rFoot;
      const side = f === 0 ? -1 : 1;
      const e2 = (pelvis.x + rx * 0.9 * side - foot.x) * rx + (pelvis.y + ry * 0.9 * side - foot.y) * ry;
      const d2 = Math.max(-0.08, Math.min(0.08, e2 * 0.12));
      addVel(foot, rx * d2, ry * d2);
    }
  }

  // static friction: a planted foot does not creep along the ground
  if (!walker) {
    lFoot.grip = 0.95;
    rFoot.grip = 0.95;
  }
  for (let f = 0; f < 2; f++) {
    const foot = f === 0 ? lFoot : rFoot;
    if (foot.grip > 0.5 && (foot.gt ?? 99) < 2) {
      const vx = foot.x - foot.px;
      const vy = foot.y - foot.py;
      const vr = vx * rx + vy * ry;
      foot.px += vr * rx * 0.9;
      foot.py += vr * ry * 0.9;
    }
  }

  // idle humans are calm: strong joint damping while standing still
  if (!walker) {
    for (let i = 0; i < pts.length; i++) {
      const q = pts[i];
      q.px = q.x - (q.x - q.px) * 0.78;
      q.py = q.y - (q.y - q.py) * 0.78;
    }
  }

  // ---- upright: a pose spring pulls neck and head to their slots above the pelvis ----
  const nEx = pelvis.x + ux * 3.4 - neck.x;
  const nEy = pelvis.y + uy * 3.4 - neck.y;
  const hEx = pelvis.x + ux * 5.0 - head.x;
  const hEy = pelvis.y + uy * 5.0 - head.y;
  const nl = Math.hypot(nEx, nEy);
  const hl = Math.hypot(hEx, hEy);
  const nk = Math.min(TUNE.poseClamp, nl * TUNE.poseN) / (nl || 1);
  const hk = Math.min(TUNE.poseClamp, hl * TUNE.poseH) / (hl || 1);
  // A radial pull cannot rotate a link that is flipped over: when the torso is
  // leaning past horizontal, add a sideways kick toward the shortest way up.
  const headUp = (head.x - pelvis.x) * ux + (head.y - pelvis.y) * uy;
  if (headUp < 3.2) {
    const lean = (head.x - pelvis.x) * rx + (head.y - pelvis.y) * ry;
    const side = lean > 0.05 ? 1 : lean < -0.05 ? -1 : ent.dir >= 0 ? 1 : -1;
    // swing the head over the top: sideways AND upward, scaled by how far it is from upright
    const k = Math.min(1, (3.2 - headUp) / 4);
    addVel(head, rx * side * 0.1 * -k + ux * TUNE.getUp * k, ry * side * 0.1 * -k + uy * TUNE.getUp * k);
    addVel(neck, ux * TUNE.getUp * 0.7 * k, uy * TUNE.getUp * 0.7 * k);
    addPelvis(b, -ux * 0.12 * k, -uy * 0.12 * k);
  }
  addVel(neck, nEx * nk, nEy * nk);
  addVel(head, hEx * hk, hEy * hk);
  addPelvis(b, -nEx * nk * TUNE.poseReact, -nEy * nk * TUNE.poseReact);

  // ---- walking ----
  if (!walker) return;
  const dir = ent.dir >= 0 ? 1 : -1;

  // forward drive along the ground
  const pv = ((pelvis.x - pelvis.px) * rx + (pelvis.y - pelvis.py) * ry) * BODY_SUBSTEPS;
  const want = dir * HUMAN_WALK_SPEED * pace;
  let dv = (want - pv) * TUNE.driveGain;
  dv = Math.max(-0.07, Math.min(0.07, dv));
  addPelvis(b, rx * dv, ry * dv);
  addVel(neck, rx * dv * 0.5, ry * dv * 0.5);
  addVel(head, rx * dv * 0.25, ry * dv * 0.25);

  // gait: one foot swings forward while the other grips the ground
  b.swingT += pace > 1.2 ? 2 : 1;
  const swingFoot = b.swing === 0 ? lFoot : rFoot;
  const stanceFoot = b.swing === 0 ? rFoot : lFoot;
  const t = Math.min(1, b.swingT / HUMAN_SWING_TICKS);
  const reach = HUMAN_STRIDE * dir;
  const tx = pelvis.x + rx * reach + -ux * HUMAN_STAND_HEIGHT * 0.96;
  const ty = pelvis.y + ry * reach + -uy * HUMAN_STAND_HEIGHT * 0.96;
  const lh = Math.sin(t * Math.PI) * 1.7;
  const gx = tx + ux * lh;
  const gy = ty + uy * lh;
  shift(swingFoot, (gx - swingFoot.x) * TUNE.swingGain, (gy - swingFoot.y) * TUNE.swingGain);
  swingFoot.grip = 0;
  stanceFoot.grip = 0.95;
  if (b.swingT >= HUMAN_SWING_TICKS && ((swingFoot.gt ?? 99) < 3 || b.swingT > HUMAN_SWING_TICKS + 10)) {
    b.swing = b.swing === 0 ? 1 : 0;
    b.swingT = 0;
  }

  // knees bend forward, arms counter-swing
  addVel(pts[H_L_KNEE], rx * dir * 0.012, ry * dir * 0.012);
  addVel(pts[H_R_KNEE], rx * dir * 0.012, ry * dir * 0.012);
  const lf = (lFoot.x - pelvis.x) * rx + (lFoot.y - pelvis.y) * ry;
  const rf = (rFoot.x - pelvis.x) * rx + (rFoot.y - pelvis.y) * ry;
  const lhTx = neck.x + -ux * 3.0 + rx * (-rf * 0.55);
  const lhTy = neck.y + -uy * 3.0 + ry * (-rf * 0.55);
  const rhTx = neck.x + -ux * 3.0 + rx * (-lf * 0.55);
  const rhTy = neck.y + -uy * 3.0 + ry * (-lf * 0.55);
  const lHand = pts[H_L_HAND];
  const rHand = pts[H_R_HAND];
  addVel(lHand, (lhTx - lHand.x) * 0.05, (lhTy - lHand.y) * 0.05);
  addVel(rHand, (rhTx - rHand.x) * 0.05, (rhTy - rHand.y) * 0.05);

  // obstacles: hop over low ledges, turn around at walls
  if (b.hop > 0) b.hop--;
  const aheadX = pelvis.x + rx * dir * 3.0;
  const aheadY = pelvis.y + ry * dir * 3.0;
  const wallLow = solidAt(grid, aheadX, aheadY);
  if (wallLow) {
    const clearUp = !solidAt(grid, aheadX + ux * 4.0, aheadY + uy * 4.0);
    if (clearUp && b.hop === 0) {
      for (let i = 0; i < pts.length; i++) addVel(pts[i], ux * 0.26, uy * 0.26);
      b.hop = 30;
    } else if (!clearUp) {
      ent.dir = -dir;
    }
  }
  if (ent.timer % 20 === 0) hooks.toggleSwitchAt(Math.round(pelvis.x), Math.round(pelvis.y), 3);
}
