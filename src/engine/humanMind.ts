import { isMolten, isPlague } from './materialsTable';
import { byHearth, mortal } from './humanSurvival';
import { built, has } from './techTree';
import { stageOf } from './humanCivic';
import { findGap, storeOf } from './humanTown';
import { floorOf } from './humanLife';
import { BodyState, Entity, MAT } from '../types/sandbox';
import { Grid } from './grid';
import { XorShift32 } from './rng';
import { STAND_DEPTH, bankOn, depthAt, surfaceAt } from './humanSwim';
import { feelNeeds, isDoorway, isPassablePlant, liveLife } from './humanLife';
import { MAT_STATE, STATE_GAS, STATE_LIQUID, STATE_POWDER, STATE_SOLID, heatQToCelsius } from './materialsTable';

/**
 * What a person in the world senses and decides: danger, drops, deep water, breath,
 * burns, shocks and hard landings. The muscles that carry the decisions out are in bodies.ts.
 */

const HEAD = 0;
const NECK = 1;
const PELVIS = 2;
const FEET = [8, 10];

/** Falls higher than this (cells) hurt; about three times as high kills. */
const SAFE_DROP = 18;
const DROP_DMG = 3;
/** Ticks a person lasts with the head under water or sand. */
export const AIR_TICKS = 600;
const SIGHT = 18;

interface Axes {
  ux: number;
  uy: number;
  rx: number;
  ry: number;
}

function at(grid: Grid, x: number, y: number): number {
  const ix = Math.round(x);
  const iy = Math.round(y);
  return grid.inBounds(ix, iy) ? iy * grid.width + ix : -1;
}

/** Something a person would not walk into. */
function isHazard(grid: Grid, i: number): boolean {
  const id = grid.type[i];
  if (id === MAT.EMPTY) return false;
  if (id === MAT.FIRE || id === MAT.BLUE_FIRE || isMolten(id) || isPlague(id) || id === MAT.ACID || id === MAT.LIGHTNING) return true;
  if ((id === MAT.WATER || id === MAT.SALT_WATER) && grid.data[i] >= 40) return true;
  return MAT_STATE[id] !== STATE_GAS && heatQToCelsius(grid.heat[i]) > 120;
}

const blocks = (grid: Grid, i: number): boolean =>
  i < 0 || (!isDoorway(grid, i) && !isPassablePlant(grid.type[i]) && (MAT_STATE[grid.type[i]] === STATE_SOLID || MAT_STATE[grid.type[i]] === STATE_POWDER));

/** Horizontal offset (-1, 1 or 0) towards the nearest danger in sight, 0 when there is none. */
function dangerSide(grid: Grid, px: number, py: number, a: Axes): number {
  for (let r = 1; r <= SIGHT; r++) {
    for (const side of [-1, 1]) {
      for (let u = -4; u <= 6; u += 2) {
        const i = at(grid, px + a.rx * r * side + a.ux * u, py + a.ry * r * side + a.uy * u);
        if (i < 0 || !isHazard(grid, i)) continue;
        // a wall in between hides it
        let hidden = false;
        for (let k = 1; k < r && !hidden; k++) {
          const j = at(grid, px + a.rx * k * side + a.ux * Math.max(u, 0), py + a.ry * k * side + a.uy * Math.max(u, 0));
          hidden = j >= 0 && MAT_STATE[grid.type[j]] === STATE_SOLID;
        }
        if (!hidden) return side;
      }
    }
  }
  return 0;
}

/** The side with less fire to get through: how far the flames reach each way. Zero if neither is better. */
function wayOut(grid: Grid, px: number, py: number): number {
  const reach = (side: number): number => {
    let last = 0;
    for (let r = 1; r <= 40; r++) {
      for (let dy = -6; dy <= 7; dy++) {
        const i = at(grid, px + r * side, py + dy);
        if (i >= 0 && (grid.type[i] === MAT.FIRE || grid.type[i] === MAT.BLUE_FIRE || isMolten(grid.type[i]))) last = r;
      }
    }
    return last;
  };
  const left = reach(-1);
  const right = reach(1);
  return left === right ? 0 : left < right ? -1 : 1;
}

/** Fire within a step of where someone stands. */
function flamesClose(grid: Grid, px: number, py: number): boolean {
  for (let dx = -4; dx <= 4; dx++) {
    for (let dy = -5; dy <= 7; dy++) {
      const i = at(grid, px + dx, py + dy);
      if (i >= 0 && (grid.type[i] === MAT.FIRE || grid.type[i] === MAT.BLUE_FIRE || isMolten(grid.type[i]))) return true;
    }
  }
  return false;
}

/** Which way is water deep enough to put a burning person out, if any is near. */
function waterSide(grid: Grid, px: number, py: number, a: Axes): number {
  for (let r = 2; r <= 45; r++) {
    for (const side of [-1, 1]) {
      for (let d = 0; d <= 10; d++) {
        const i = at(grid, px + a.rx * r * side - a.ux * d, py + a.ry * r * side - a.uy * d);
        if (i < 0) break;
        const id = grid.type[i];
        if ((id === MAT.WATER && grid.data[i] < 40) || id === MAT.SALT_WATER) return side;
        if (blocks(grid, i)) break;
      }
    }
  }
  return 0;
}

function burningHere(grid: Grid, pts: BodyState['pts']): boolean {
  return pts.some((p) => {
    const i = at(grid, p.x, p.y);
    return i >= 0 && (grid.type[i] === MAT.FIRE || grid.type[i] === MAT.BLUE_FIRE || isMolten(grid.type[i]));
  });
}

/** Deep water ahead that a fit swimmer would take on: clean, not too cold, with a far bank to reach. */
function canCross(grid: Grid, b: BodyState, px: number, py: number, dir: number): boolean {
  if (b.health < 60 || (b.stamina ?? 100) < 50 || (b.tired ?? 0) > 80) return false;
  const x = Math.round(px) + dir * 4;
  const surface = surfaceAt(grid, x, py + 8);
  if (surface < 0 || depthAt(grid, x, surface) < STAND_DEPTH) return false;
  const i = surface * grid.width + x;
  const id = grid.type[i];
  if (!b.onFire && ((id !== MAT.WATER && id !== MAT.SALT_WATER) || grid.data[i] >= 40)) return false;
  const temp = heatQToCelsius(grid.heat[i]);
  if (temp < 10 || temp > 45) return false;
  const far = bankOn(grid, x, surface, dir, 8);
  return far !== null && far.far <= 90;
}

/** Is the ground a step ahead safe to walk onto? */
/** Ground farther below the hips than this is a pit, not a step down. */
const LOWEST_STEP = 14;

function footingAhead(grid: Grid, px: number, py: number, a: Axes, dir: number): boolean {
  const x = px + a.rx * dir * 3.5;
  const y = py + a.ry * dir * 3.5;
  let water = 0;
  for (let d = 0; d <= SIGHT; d++) {
    const i = at(grid, x - a.ux * d, y - a.uy * d);
    if (i < 0) return true;
    if (isHazard(grid, i)) return false;
    if (MAT_STATE[grid.type[i]] === STATE_LIQUID) {
      if (++water > 6) return false; // too deep to wade
    } else if (blocks(grid, i)) return d <= LOWEST_STEP;
  }
  return false; // a drop
}

function nearestShore(grid: Grid, px: number, py: number, a: Axes): number {
  for (let r = 3; r <= 80; r++) {
    for (const side of [-1, 1]) {
      const i = at(grid, px + a.rx * r * side + a.ux * 2, py + a.ry * r * side + a.uy * 2);
      if (i >= 0 && blocks(grid, i)) return side;
    }
  }
  return 0;
}

/** Kept fires, then charcoal, make the winter easier to bear. */
const warmth = (grid: Grid): number => {
  const store = storeOf(grid);
  return (has(store, 'fire') ? 0.8 : 1) * (has(store, 'charcoal') ? 0.75 : 1) * (has(store, 'bricks') ? 0.85 : 1) * (built(store, 'tent') ? 0.9 : 1);
};

/** Whether there is reason to run rather than walk. Only danger moves someone who is worn out. */
function inAHurry(b: BodyState): boolean {
  const goal = b.goal;
  // fire: water and earth are fetched at a run, and so is the way to safety
  if (b.alarm !== undefined && (goal === 'flee' || goal === 'shelter' || goal === 'follow' || goal === 'douse' || goal === 'dig' || (b.alarmFire && goal === 'drink'))) return true;
  if ((b.tired ?? 0) > 80) return false;
  // parched, starving, or frozen and making for a roof
  if (goal === 'drink' && (b.thirst ?? 0) > 80) return true;
  if ((goal === 'eat' || goal === 'forage' || goal === 'fish' || goal === 'bread' || goal === 'store') && (b.hunger ?? 0) > 85) return true;
  return goal === 'shelter' && b.chilled === true;
}

/** Out of their depth: chest under water. Wading to the hips is still walking. */
export function isSwimming(b: BodyState, grid: Grid): boolean {
  const chest = b.pts[NECK];
  const i = at(grid, chest.x, chest.y);
  return i >= 0 && b.submerged > 0 && MAT_STATE[grid.type[i]] === STATE_LIQUID;
}

/** Forget how high we were (after being carried or teleported). */
export function resetFall(b: BodyState): void {
  b.peak = undefined;
}

/**
 * Updates senses, injuries and intentions for one tick.
 * Returns how fast the person wants to walk, as a multiple of the normal pace (0 = stand).
 */
export function thinkHuman(
  ent: Entity, b: BodyState, grid: Grid, rng: XorShift32, a: Axes, people: Entity[] = []
): number {
  if (!b.alive) return 0;
  const pts = b.pts;
  const pelvis = pts[PELVIS];
  const walker = ent.kind === 'walker';
  const swimming = isSwimming(b, grid);
  const grounded = b.groundTimer < 3;
  let hurt = 0;

  // ---- hard landings ----
  const height = pelvis.x * a.ux + pelvis.y * a.uy;
  if (b.submerged > 0) b.peak = height;
  else if (grounded) {
    const drop = (b.peak ?? height) - height;
    // loose ground (sand, snow) takes some of the blow
    const under = at(grid, pts[FEET[0]].x - a.ux * 1.5, pts[FEET[0]].y - a.uy * 1.5);
    const safe = under >= 0 && MAT_STATE[grid.type[under]] === STATE_POWDER ? SAFE_DROP * 1.6 : SAFE_DROP;
    if (drop > safe) {
      b.health -= (drop - safe) * DROP_DMG;
      // a bad landing knocks the wind out of them
      if (drop > safe + 6) b.stun = Math.min(60, Math.round((drop - safe) * 2));
    }
    b.peak = height;
  } else b.peak = Math.max(b.peak ?? height, height);

  // ---- breath ----
  const hi = at(grid, pts[HEAD].x, pts[HEAD].y);
  const smothered =
    hi >= 0 && (MAT_STATE[grid.type[hi]] === STATE_LIQUID || MAT_STATE[grid.type[hi]] === STATE_POWDER);
  b.air = smothered ? Math.max(0, (b.air ?? AIR_TICKS) - 1) : Math.min(AIR_TICKS, (b.air ?? AIR_TICKS) + 6);
  // tipped head first into shallow water with their legs up the bank: they turn themselves over
  if (walker && smothered && b.air < AIR_TICKS - 120) {
    const head = pts[HEAD];
    if ((head.x - pelvis.x) * a.ux + (head.y - pelvis.y) * a.uy < -1) {
      const ox = pelvis.x;
      const oy = pelvis.y;
      for (const p of pts) {
        for (const [kx, ky] of [['x', 'y'], ['px', 'py']] as const) {
          const up = (p[kx] - ox) * a.ux + (p[ky] - oy) * a.uy;
          p[kx] -= 2 * up * a.ux;
          p[ky] -= 2 * up * a.uy;
        }
      }
    }
  }
  if (b.air === 0) hurt += 0.3;

  // ---- fire, electricity, cold ----
  let shocked = false;
  let coldest = 0;
  let around = 100;
  for (const p of pts) {
    const i = at(grid, p.x, p.y);
    if (i < 0) continue;
    const id = grid.type[i];
    if (id === MAT.FIRE || id === MAT.BLUE_FIRE || isMolten(id)) b.onFire = 200;
    if (grid.getVolt(i) > 1) shocked = true;
    coldest = Math.min(coldest, heatQToCelsius(grid.heat[i]));
    around = Math.min(around, heatQToCelsius(grid.heat[i]));
  }
  if (b.submerged > 0) b.onFire = 0;
  if (b.onFire && b.onFire > 0) {
    b.onFire--;
    hurt += 0.1;
  }
  if (shocked) {
    hurt += 0.6;
    b.stun = Math.max(b.stun ?? 0, 20);
    for (const p of pts) {
      p.px += (rng.nextFloat() - 0.5) * 0.12;
      p.py += (rng.nextFloat() - 0.5) * 0.12;
    }
  }
  if (coldest < -25 && !b.indoors) hurt += (-25 - coldest) / 1500;
  b.chilled = around < 2 || (b.chilled === true && around < 10);

  // out in the winter the cold creeps in; a roof or a fire drives it out
  const sheltered = b.indoors || around > 30 || !b.winter || byHearth(grid, pelvis.x);
  b.cold = Math.max(0, Math.min(100, (b.cold ?? 0) + (sheltered ? (has(storeOf(grid), 'glass') ? -0.22 : -0.15) : 0.035 * (has(storeOf(grid), 'weaving') ? 0.65 : 1) * ((b.knows ?? 0) & 8 ? 0.45 : 1) * (b.trait === 'hardy' ? 0.6 : 1) * warmth(grid))));
  // left out in it long enough, the cold can kill
  if (b.cold > 95 && b.health > (mortal(storeOf(grid)) ? 0 : 70)) hurt += 0.004;

  b.health -= hurt;
  if (b.health <= 0) {
    b.alive = false;
    return 0;
  }
  // nobody mends while they go without
  if (hurt === 0 && !b.onFire && (b.thirst ?? 0) < 100 && (b.hunger ?? 0) < 100) b.health = Math.min(100, b.health + 0.01);
  if (b.stun && b.stun > 0) {
    b.stun--;
    return 0;
  }

  // set again below by whoever stays inside
  b.indoors = false;

  // ---- decisions ----
  if (walker) feelNeeds(ent, b, grid);
  if (b.panic && b.panic > 0) b.panic--;
  const beat = ent.timer + ent.id * 97;

  // a walker in deep water swims (humanSwim.ts); in shallow water life goes on
  const byPose = walker && a.uy < -0.9;
  if (byPose && b.swim) return 0;

  if (swimming && !byPose) {
    // head up, then make for the nearest bank and clamber out
    const k = 1 / 4;
    for (const [n, f] of [[HEAD, 0.07], [NECK, 0.05]] as const) {
      pts[n].px -= a.ux * f * k;
      pts[n].py -= a.uy * f * k;
    }
    for (const n of FEET) {
      const kick = Math.sin(beat * 0.3 + n) * 0.06 * k;
      pts[n].px -= a.rx * kick;
      pts[n].py -= a.ry * kick;
    }
    if (beat % 20 === 0) {
      const side = nearestShore(grid, pelvis.x, pelvis.y, a);
      if (side) ent.dir = side;
    }
    const dir = ent.dir >= 0 ? 1 : -1;
    const ledge = blocks(grid, at(grid, pelvis.x + a.rx * dir * 3, pelvis.y + a.ry * dir * 3));
    const strength = b.health < 35 ? 0.5 : 1;
    for (const p of pts) {
      p.px -= (a.rx * dir * 0.012 * strength + (ledge ? a.ux * 0.09 * strength : 0)) * k;
      p.py -= (a.ry * dir * 0.012 * strength + (ledge ? a.uy * 0.09 * strength : 0)) * k;
    }
    return 0;
  }

  // someone carrying water against the fire stands their ground until it is close
  const firefighting =
    b.alarmFire === true && b.size === undefined && (b.goal === 'dig' || (b.goal === 'douse' && (b.bucket ?? 0) > 0)) &&
    // but not with flames at their feet, nor once they are hurt
    b.health > 75 && !flamesClose(grid, pelvis.x, pelvis.y);
  if (beat % 6 === 0 && !firefighting) {
    const side = dangerSide(grid, pelvis.x, pelvis.y, a);
    if (side) {
      // with the village fire known, run from it, not merely from the last flicker seen
      ent.dir = b.alarmFire && b.alarm !== undefined ? wayOut(grid, pelvis.x, pelvis.y) || (pelvis.x >= b.alarm ? 1 : -1) : -side;
      b.panic = 90;
    }
  }
  if (b.onFire) b.panic = 30;
  const running = (b.panic ?? 0) > 0;

  // a standing figure that is not a walker only runs when it has to
  if (!walker) return 0;

  // on fire: into water if there is some close by, otherwise drop and roll
  b.rolling = false;
  if (b.onFire && grounded) {
    // standing in the flames themselves: get out of them before anything else
    if (burningHere(grid, pts)) {
      if (b.alarm !== undefined) ent.dir = wayOut(grid, pelvis.x, pelvis.y) || (pelvis.x >= b.alarm ? 1 : -1);
      return 1.8;
    }
    const wet = waterSide(grid, pelvis.x, pelvis.y, a);
    if (wet) {
      ent.dir = wet;
      return 1.8;
    }
    if (!burningHere(grid, pts)) {
      b.rolling = true;
      b.act = 'roll';
      b.onFire = Math.max(0, b.onFire - 3);
      return 0;
    }
  }

  // with nothing to fear, get on with the day
  let plan: 'walk' | 'stay' | 'free' = 'free';
  if (running || !grounded) b.act = undefined;
  else plan = liveLife(ent, b, grid, rng, a, people);
  if (plan === 'stay') return 0;

  const heading = ent.dir >= 0 ? 1 : -1;
  if (grounded && !footingAhead(grid, pelvis.x, pelvis.y, a, heading)) {
    // someone with somewhere to be takes note of a gap worth bridging
    if (plan === 'walk' && !b.gap && b.size === undefined && a.uy < -0.9) {
      const floor = b.homeY ?? floorOf(grid, Math.round(pelvis.x), Math.round(pelvis.y));
      const gap = findGap(grid, Math.round(pelvis.x), floor, heading);
      if (gap) b.gap = { ...gap, y: floor };
    }
    // a swimmer crosses water that lies between them and where they are going (or from danger)
    if ((plan === 'walk' || running) && a.uy < -0.9 && canCross(grid, b, pelvis.x, pelvis.y, heading)) {
      b.cross = heading;
      return 1;
    }
    const back = ent.dir >= 0 ? -1 : 1;
    if (plan === 'walk') b.stuck = (b.stuck ?? 0) + 4;
    // someone on fire stops looking where they are going
    if (!b.onFire) {
      if (running || !footingAhead(grid, pelvis.x, pelvis.y, a, back)) return 0;
      ent.dir = back;
    }
  }

  // now and then people stop and look around
  if (!running && plan === 'free') {
    const phase = beat % 720;
    if (phase > 220) {
      // with nothing to do they stroll a few steps and then stay put, instead of pacing up and down
      if (phase === 470 && (ent.id + Math.floor(beat / 720)) % 2 === 0) ent.dir *= -1;
      return 0;
    }
  }
  // caught off balance: stop and find their feet before going on
  const lean = (pts[HEAD].x - pelvis.x) * a.ux + (pts[HEAD].y - pelvis.y) * a.uy;
  if (grounded && lean < 4.2) return 0;
  // the old take their time
  // setts underfoot: everybody gets along faster on the paved street
  const road = storeOf(grid).road;
  const paved = road?.laid && pelvis.x >= road.x0 && pelvis.x < road.x0 + road.laid && Math.abs(pelvis.y + 6 - road.floor) < 4 ? 1.3 : 1;
  const pace = paved * (b.alarm !== undefined && built(storeOf(grid), 'tower') ? 1.2 : 1) * (b.health < 35 ? 0.45 : b.health < 70 ? 0.7 : 1) * (stageOf(b) === 'Elder' ? 0.8 : 1);
  const rushing = plan === 'walk' && inAHurry(b);
  if ((running || rushing) && b.health >= 35) {
    // running takes it out of a person
    b.tired = Math.min(100, (b.tired ?? 0) + 0.004);
    return pace * 1.8;
  }
  return pace;
}
