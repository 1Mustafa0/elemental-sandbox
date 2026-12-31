/**
 * What the village does when one of its own dies: somebody close carries them to the burying
 * ground and digs a grave, the household gathers, the children are taken in, an empty house
 * passes on, and those who miss them come back to the stone.
 */
import { BodyState, Entity, MAT } from '../types/sandbox';
import type { Grid } from './grid';
import { bondWith, FRIEND_AT } from './humanBonds';
import { MAT_STATE, STATE_POWDER, STATE_SOLID } from './materialsTable';
import { note, personName } from './humanCivic';
import { HOUSE_COST } from './humanLife';
import { storeOf, type Store } from './humanTown';

const DIG_TICKS = 240;
const MOURN_TICKS = 700;
const GRAVE_GAP = 6;

export interface Grave {
  x: number;
  floor: number;
  name: string;
  id: number;
}

const human = (e: Entity): boolean => e.body?.kind === 'human';
const px = (e: Entity): number => Math.round(e.body!.pts[2].x);

/** Flat, dry, open ground a grave can be cut into. */
function fit(grid: Grid, x: number, floor: number): boolean {
  if (x < 2 || x >= grid.width - 2 || floor >= grid.height || floor < 8) return false;
  for (let dx = -2; dx <= 2; dx++) {
    const under = grid.type[floor * grid.width + x + dx];
    if (MAT_STATE[under] !== STATE_SOLID && MAT_STATE[under] !== STATE_POWDER) return false;
    for (let h = 1; h <= 5; h++) {
      const id = grid.type[(floor - h) * grid.width + x + dx];
      if (id !== MAT.EMPTY && id !== MAT.GRASS && id !== MAT.FLOWER) return false;
    }
  }
  return true;
}

/** A level, dry stretch of ground set apart for the dead, out past the houses. */
function cemetery(grid: Grid, store: Store, homes: number[], floor: number, near: number): Store['cemetery'] {
  const centre = homes.length ? Math.round(homes.reduce((n, h) => n + h, 0) / homes.length) : Math.round(near);
  const surface = (x: number): number => {
    for (let y = floor - 20; y <= floor + 20; y++) if (fit(grid, x, y)) return y;
    return -1;
  };
  const other = (x: number, wide: number): boolean =>
    homes.some((h) => x < h + 24 && x + wide > h - 8) ||
    (store.works ?? []).some((w) => x < w.x + 22 && x + wide > w.x - 4) ||
    [store.field, store.mill].some((f) => !!f && x < f.x + 30 && x + wide > f.x - 6) ||
    (!!store.mine && x + wide > store.mine.x0 - 20);
  for (const wide of [34, 18]) {
    for (let r = 24; r < grid.width; r++) {
      for (const x of [centre - r - wide, centre + r]) {
        if (x < 4 || x + wide >= grid.width - 4 || other(x, wide)) continue;
        const level = surface(x + 2);
        if (level < 0) continue;
        let flat = true;
        for (let cx = x + 2; flat && cx <= x + wide - 2; cx += 2) flat = fit(grid, cx, level);
        if (flat) return { x, floor: level, wide };
      }
    }
  }
  return undefined;
}

/** The next free place: graves lie together, in the cemetery where there is room for one. */
function plot(grid: Grid, store: Store, homes: number[], floor: number, near: number, taken: number[]): number {
  const clear = (x: number) =>
    fit(grid, x, floor) &&
    !homes.some((h) => x > h - 6 && x < h + 22) &&
    ![...(store.graves ?? []).map((g) => g.x), ...taken].some((t) => Math.abs(t - x) < GRAVE_GAP);
  const ground = (store.cemetery ??= cemetery(grid, store, homes, floor, near));
  if (ground) {
    for (let x = ground.x + 8; x <= ground.x + ground.wide - 6; x += GRAVE_GAP) {
      if (fit(grid, x, ground.floor) && ![...(store.graves ?? []).map((g) => g.x), ...taken].some((t) => Math.abs(t - x) < GRAVE_GAP)) return x;
    }
  }
  const from = store.graves?.[0]?.x ?? (homes.length ? Math.max(...homes) + 30 : near);
  for (let r = 0; r < grid.width; r++) {
    for (const x of [from + r, from - r]) if (clear(x)) return x;
  }
  return -1;
}

/** Spouse, child, parent or friend. */
const close = (mourner: Entity, gone: Entity): boolean => {
  const m = mourner.body!;
  return m.spouse === gone.id || m.parent === gone.id || gone.body!.parent === mourner.id || bondWith(m, gone.id) >= FRIEND_AT;
};

const free = (b: BodyState): boolean =>
  b.alive && !b.onFire && !b.swim && b.alarm === undefined && !b.funeral && (b.thirst ?? 0) < 70 && (b.hunger ?? 0) < 75 && b.health > 40;

/** Children are taken in, a marriage ends, and an empty house goes to someone without one. */
export function bereave(people: Entity[], gone: Entity, store: Store, tick: number): void {
  const widow = people.find((e) => e.body!.spouse === gone.id);
  if (widow) widow.body!.spouse = undefined;
  for (const child of people) {
    const c = child.body!;
    if (c.size === undefined || c.parent !== gone.id) continue;
    const grown = people.filter((e) => e.body!.size === undefined);
    const keeper = widow ?? grown.sort((a, b) => bondWith(c, b.id) - bondWith(c, a.id) || Math.abs(px(a) - px(child)) - Math.abs(px(b) - px(child)))[0];
    if (!keeper) continue;
    c.parent = keeper.id;
    note(store, tick, `🤝 ${personName(keeper.id)} is looking after ${personName(child.id)}`);
  }
  const g = gone.body!;
  if (g.home === undefined || (g.built ?? 0) < HOUSE_COST || people.some((e) => e.body!.home === g.home)) return;
  const heir = people.find((e) => e.body!.size === undefined && (e.body!.built ?? 0) < HOUSE_COST);
  if (!heir) return;
  heir.body!.home = g.home;
  heir.body!.homeY = g.homeY;
  heir.body!.built = g.built;
  note(store, tick, `🔑 ${personName(heir.id)} moved into ${personName(gone.id)}'s house`);
}

/** Runs every half second: someone takes up the duty, and the grieving visit. */
export function funeralStep(entities: Entity[], grid: Grid, tick: number): void {
  const store = storeOf(grid);
  store.now = tick;
  const all = entities.filter(human);
  const people = all.filter((e) => e.body!.alive);

  for (const e of people) {
    const b = e.body!;
    const duty = b.funeral;
    // called away: danger, thirst or hunger come first, and someone can take over later
    if (duty && (b.goal !== 'bury' || b.alarm !== undefined || (b.thirst ?? 0) > 85 || (b.hunger ?? 0) > 90)) {
      b.funeral = undefined;
      if (b.goal === 'bury') b.goal = undefined;
    }
    if (b.goal === 'mourn' && (b.until ?? 0) <= tick) b.goal = undefined;
  }

  for (const gone of all) {
    const g = gone.body!;
    if (g.alive || g.buried) continue;
    if (people.some((e) => e.body!.funeral?.dead === gone.id)) continue;
    const bearer = people
      .filter((e) => e.body!.size === undefined && free(e.body!))
      .sort((a, b) => Number(close(b, gone)) - Number(close(a, gone)) || Math.abs(px(a) - px(gone)) - Math.abs(px(b) - px(gone)))[0];
    if (!bearer) continue;
    const b = bearer.body!;
    const floor = b.homeY ?? g.homeY ?? Math.round(b.pts[2].y) + 6;
    const homes = all.map((e) => e.body!.home).filter((h): h is number => h !== undefined);
    // graves still being dug are spoken for too
    const taken = people.map((e) => e.body!.funeral?.x).filter((t): t is number => t !== undefined);
    const x = plot(grid, store, homes, floor, px(gone), taken);
    if (x < 0) continue;
    const inside = store.cemetery && x >= store.cemetery.x && x <= store.cemetery.x + store.cemetery.wide;
    b.funeral = { dead: gone.id, x, floor: inside ? store.cemetery!.floor : floor, carrying: false, dug: 0 };
    b.goal = 'bury';
    b.to = px(gone);
    b.best = undefined;
    b.stuck = 0;
  }

  if (tick % 900 >= 30) return;
  // those who still miss someone go back to the stone when there is nothing pressing
  for (const e of people) {
    const b = e.body!;
    if (!b.grief || b.goal || !free(b) || b.night) continue;
    const grave = (store.graves ?? []).find((g) => bondWith(b, g.id) >= FRIEND_AT);
    if (grave) mourn(e, grave.x, tick + MOURN_TICKS / 2);
  }
}

function mourn(e: Entity, x: number, until: number): void {
  const b = e.body!;
  b.goal = 'mourn';
  b.to = x + ((e.id % 5) - 2) * 3;
  b.until = until;
  b.best = undefined;
  b.stuck = 0;
}

/** The bearer's part, once they have walked to where they were going. */
export function attendFuneral(grid: Grid, ent: Entity, b: BodyState, people: Entity[]): 'stay' | 'free' {
  const tick = storeOf(grid).now ?? 0;
  const duty = b.funeral;
  const gone = duty && people.find((e) => e.id === duty.dead);
  if (!duty || !gone?.body || gone.body.alive || gone.body.buried) {
    b.funeral = undefined;
    b.goal = undefined;
    return 'free';
  }
  if (!duty.carrying) {
    duty.carrying = true;
    gone.body.carriedBy = ent.id;
    b.to = duty.x - 3;
    b.best = undefined;
    b.stuck = 0;
    return 'stay';
  }
  ent.dir = duty.x >= b.pts[2].x ? 1 : -1;
  b.act = 'work';
  if (duty.dug === 0) {
    gone.body.carriedBy = undefined;
    for (const o of people) {
      if (o !== ent && human(o) && o.body!.alive && free(o.body!) && close(o, gone)) mourn(o, duty.x, tick + MOURN_TICKS);
    }
  }
  if (++duty.dug < DIG_TICKS) return 'stay';
  const store = storeOf(grid);
  store.graves = [...(store.graves ?? []), { x: duty.x, floor: duty.floor, name: personName(gone.id), id: gone.id }];
  gone.body.buried = true;
  note(store, tick, `⚰️ ${personName(ent.id)} laid ${personName(gone.id)} to rest`);
  b.funeral = undefined;
  mourn(ent, duty.x, tick + MOURN_TICKS / 2);
  return 'stay';
}
