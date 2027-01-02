import { isMolten, isPlague } from './materialsTable';
import { SLOW_BURN_LIFE } from './materialsTable';
import { civicStep } from './humanCivic';
import { townNeed } from './humanFarm';
import { climate } from './weather';
import { socialStep } from './humanBonds';
import { Entity, MAT } from '../types/sandbox';
import type { Grid } from './grid';
import type { XorShift32 } from './rng';
import { HOUSE_COST, isPassablePlant } from './humanLife';
import { assignJobs, isNight, regrow, storeOf, type Store } from './humanTown';
import { HALL_ROWS, hallBuilt } from './humanPurpose';
import { invent, WELL_SPRING, WELL_DEPTH } from './humanInvent';
import { ELDER_AGE, lifespan, note, personName } from './humanCivic';
import { collapse } from './humanCollapse';
import { ageOrders } from './humanChief';
import { claimGrove } from './humanWorks';
import { growGrove } from './forestry';

/**
 * What concerns the village as a whole: raising the alarm when something threatens the houses,
 * and new children for households that are housed, fed and safe.
 */

/** Enough for a lively village without weighing on the device. */
export const MAX_PEOPLE = 8;
/** Mark (grid.data) of a stone cell that a spring rises through. */
export const SPRING = 201;
/** A spring brings the pool back slowly, up to its brim this many cells above the source. */
const SPRING_DEPTH = 5;
const BIRTH_EVERY = 5400;
/** A sixth of a day from the first signs to the birth. */
const CARRY_TICKS = 2400;
const MAX_YOUNG = 3;
const NEWCOMER_WAIT = 3600;
const CHILD_SIZE = 0.55;
const HOUSE_WIDE = 17;
const HOUSE_TALL = 19;
/** How far around a house trouble is noticed. */
const WATCH = 14;

interface Threat {
  x: number;
  y: number;
  fire: boolean;
}

/** One cell of water wells up above each spring, until its pool is full. */
function welling(grid: Grid, rng: XorShift32, slow: boolean): void {
  const w = grid.width;
  for (let i = 0; i < grid.size; i++) {
    const mark = grid.data[i];
    if (grid.type[i] !== MAT.STONE || (mark !== SPRING && mark !== WELL_SPRING) || (mark === SPRING && !slow)) continue;
    const depth = mark === SPRING ? SPRING_DEPTH : WELL_DEPTH;
    const x = i % w;
    const y = (i / w) | 0;
    for (let h = 1; h <= depth; h++) {
      const id = grid.type[i - h * w];
      if (id === MAT.WATER) continue;
      // whatever takes root inside a well is washed out
      if (id === MAT.EMPTY || (mark === WELL_SPRING && isPassablePlant(id))) {
        grid.setCell(x, y - h, MAT.WATER, rng);
        grid.wakeCell(x, y - h);
      }
      break;
    }
  }
}

/** Flame, or timber and crops alight inside where no tongue of flame shows yet. */
const ablaze = (grid: Grid, i: number): boolean => {
  const id = grid.type[i];
  return id === MAT.FIRE || id === MAT.BLUE_FIRE || (grid.data[i] > 0 && SLOW_BURN_LIFE[id] !== undefined);
};

/** Every fire, lava or acid cell around one house. */
function threatsAt(grid: Grid, home: number, floor: number, out: Threat[]): void {
  const x0 = Math.max(0, home - WATCH);
  const x1 = Math.min(grid.width - 1, home + HOUSE_WIDE + WATCH);
  const y0 = Math.max(0, floor - HOUSE_TALL - 6);
  const y1 = Math.min(grid.height - 1, floor);
  // from the ground up: the seat of a fire, not its smoke line
  for (let y = y1; y >= y0 && out.length < MAX_THREATS; y--) {
    for (let x = x0; x <= x1 && out.length < MAX_THREATS; x++) {
      const id = grid.type[y * grid.width + x];
      if (ablaze(grid, y * grid.width + x)) out.push({ x, y, fire: true });
      // water quenches what is molten, so that is fought like a fire; acid and plague are fled from
      else if (isMolten(id)) out.push({ x, y, fire: true });
      else if (id === MAT.ACID || isPlague(id)) out.push({ x, y, fire: false });
    }
  }
}
const MAX_THREATS = 300;
/** Smoke and glow are seen well beyond one's own doorstep. */
const SIGHT_OF_FIRE = 90;

/** Open flame anywhere across the village's ground: woods, fields, mill and stores, not only homes. */
function wildfires(grid: Grid, people: Entity[], out: Threat[]): void {
  let x0 = grid.width;
  let x1 = 0;
  let floor = 0;
  for (const e of people) {
    const b = e.body!;
    const x = Math.round(b.pts[2].x);
    x0 = Math.min(x0, x, b.home ?? x);
    x1 = Math.max(x1, x, b.home ?? x);
    floor = Math.max(floor, b.homeY ?? Math.round(b.pts[2].y) + 3);
  }
  x0 = Math.max(0, x0 - SIGHT_OF_FIRE);
  x1 = Math.min(grid.width - 1, x1 + SIGHT_OF_FIRE);
  let found = 0;
  for (let y = Math.min(grid.height - 1, floor); y >= Math.max(0, floor - 45) && found < MAX_THREATS; y--) {
    for (let x = x0; x <= x1 && found < MAX_THREATS; x++) {
      if (!ablaze(grid, y * grid.width + x) && !isMolten(grid.type[y * grid.width + x])) continue;
      out.push({ x, y, fire: true });
      found++;
    }
  }
}

export function villageStep(
  entities: Entity[],
  grid: Grid,
  rng: XorShift32,
  tick: number,
  spawn?: (kind: Entity['kind'], x: number, y: number) => Entity | null
): void {
  // rain fills wells and the pool much faster
  const air = climate(grid, tick, entities.length > 0);
  const sky = air.sky;
  if (tick % (sky === 'rain' ? 10 : 30) === 0) welling(grid, rng, tick % (sky === 'rain' ? 20 : 90) === 0);
  if (tick % 30 !== 0 || entities.length === 0) return;
  socialStep(entities);
  for (const e of entities) {
    if (!e.body) continue;
    e.body.winter = sky === 'snow';
    e.body.storm = air.storm;
    e.body.hot = air.hot;
  }
  const people = entities.filter((e) => e.body?.kind === 'human' && e.body.alive);
  if (people.length === 0) return;
  storeOf(grid).roofed = people.every((e) => e.body!.size !== undefined || (e.body!.built ?? 0) >= HOUSE_COST);

  const threats: Threat[] = [];
  for (const e of people) {
    const b = e.body!;
    if (b.home !== undefined && b.homeY !== undefined && (b.built ?? 0) > 0) threatsAt(grid, b.home, b.homeY, threats);
  }
  wildfires(grid, people, threats);
  for (const e of people) {
    const b = e.body!;
    // each one deals with the edge of the trouble nearest to them
    const px = b.pts[2].x;
    let near: Threat | undefined;
    for (const t of threats) if (!near || Math.abs(t.x - px) < Math.abs(near.x - px)) near = t;
    b.alarm = near?.x;
    b.alarmY = near?.y;
    b.alarmFire = near?.fire;
    if (!near && (b.goal === 'douse' || b.goal === 'dig' || b.goal === 'flee')) b.goal = undefined;
  }
  const threat = threats.length > 0;

  invent(people, grid);
  assignJobs(people);
  const night = isNight(tick);
  const store = storeOf(grid);
  store.need = townNeed(grid, people);
  civicStep(entities, grid, tick);
  regrow(grid, rng);
  claimGrove(store, grid, people);
  growGrove(grid, rng);
  ageOrders(grid);
  for (const text of collapse(entities, grid, rng)) note(store, tick, `🏚️ ${text}`);
  store.x = -1;
  for (const e of people) {
    const b = e.body!;
    b.night = night;
    if (store.x < 0 && b.hallX !== undefined && b.hallY !== undefined && hallBuilt(grid, b.hallX, b.hallY) >= HALL_ROWS) {
      store.x = b.hallX + 3;
      store.floor = b.hallY;
    }
  }

  if (!spawn || threat) return;
  newcomer(people, grid, store, tick, spawn);
  const settled = (e: Entity): boolean => {
    const b = e.body!;
    return (
      b.size === undefined && (b.built ?? 0) >= HOUSE_COST && b.home !== undefined && b.health > 80 &&
      (b.thirst ?? 0) < 60 && (b.hunger ?? 0) < 60 && !b.chilled && !b.panic && !b.swim && b.groundTimer < 3
    );
  };
  let count = people.length;
  for (const mother of people) {
    if (mother.id % 2 !== 0) continue;
    const b = mother.body!;
    if (b.expecting !== undefined) {
      // carried to term, then born beside her once she is safe on firm ground
      b.expecting = Math.max(0, b.expecting - 30);
      if (b.expecting > 0 || !settled(mother) || count >= MAX_PEOPLE) continue;
      // never set a newborn down over a drop: beside the mother only where there is ground
      const side = rng.chance(0.5) ? 3 : -3;
      const solid = (cx: number): boolean => b.homeY !== undefined && grid.inBounds(cx, b.homeY) && grid.type[b.homeY * grid.width + cx] !== MAT.EMPTY;
      const at = [side, -side, 0].map((d) => Math.round(b.pts[2].x) + d).find(solid);
      if (at === undefined) continue;
      const child = spawn('walker', at, b.pts[2].y - 1);
      if (!child?.body) continue;
      child.body.size = CHILD_SIZE;
      child.body.parent = mother.id;
      // the mother's trade is learnt at home
      child.body.job = b.job;
      child.body.home = b.home;
      child.body.homeY = b.homeY;
      child.body.built = HOUSE_COST;
      child.body.thirst = 10;
      child.body.hunger = 10;
      child.body.tired = 0;
      b.expecting = undefined;
      b.birthWait = BIRTH_EVERY + rng.nextInt(1800);
      count++;
      continue;
    }
    // a child is begun by a married pair, neither of them old, who live close and have food laid by
    if (!settled(mother) || (b.age ?? 0) >= ELDER_AGE || sky === 'snow' || count >= MAX_PEOPLE) continue;
    if (store.food + store.grain <= 0 && (b.hunger ?? 0) > 30) continue;
    if (!people.some((e) => e.id === b.spouse && settled(e) && (e.body!.age ?? 0) < lifespan(e.id, store) - 3000 && Math.abs(e.body!.pts[2].x - b.pts[2].x) < 120)) continue;
    if (people.filter((e) => e.body!.parent === mother.id && e.body!.size !== undefined).length >= MAX_YOUNG) continue;
    // the wait starts once there is a household to raise a child in
    if (b.birthWait === undefined) b.birthWait = BIRTH_EVERY / 2;
    if ((b.birthWait -= 30) > 0) continue;
    b.expecting = CARRY_TICKS;
  }
}

/** When the village has too few grown, working people, a traveller comes to settle. */
function newcomer(people: Entity[], grid: Grid, store: Store, tick: number, spawn: (kind: Entity['kind'], x: number, y: number) => Entity | null): void {
  const working = people.filter((e) => e.body!.size === undefined && (e.body!.age ?? 0) < ELDER_AGE);
  if (working.length >= 3 || people.length >= MAX_PEOPLE) return;
  store.newcomerAt ??= tick + NEWCOMER_WAIT;
  if (tick < store.newcomerAt) return;
  // only an established village draws travellers: somewhere with a finished house
  const host = people.find((e) => e.body!.homeY !== undefined && (e.body!.built ?? 0) >= HOUSE_COST)?.body;
  if (!host) return;
  const floor = host.homeY;
  if (floor === undefined) return;
  // they walk in from the river side of the village
  const from = store.road?.x0 ?? Math.round(host.home ?? 20);
  const at = [0, 6, 12, 18, 24].map((d) => from + d).find((x) => grid.inBounds(x, floor) && grid.type[floor * grid.width + x] !== MAT.EMPTY && grid.type[(floor - 6) * grid.width + x] === MAT.EMPTY);
  if (at === undefined) return;
  const e = spawn('walker', at, floor - 7);
  if (!e?.body) return;
  const empty = store.vacant?.[0];
  if (empty) {
    store.vacant = store.vacant!.slice(1);
    Object.assign(e.body, { home: empty.x, homeY: empty.floor, built: HOUSE_COST });
  }
  store.newcomerAt = undefined;
  note(store, tick, `🧳 ${personName(e.id)} arrived and settled in the village`);
}
