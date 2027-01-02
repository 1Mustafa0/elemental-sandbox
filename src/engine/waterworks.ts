/**
 * Running water: once there is a power station, an electric pump lifts water from the nearest
 * pond and pipes it underground to a tap at every house and to sprinklers in the field.
 */
import { MAT, type Entity } from '../types/sandbox';
import type { Grid } from './grid';
import { DOOR_X, HOUSE_COST } from './humanHouse';
import { JAR } from './household';
import { storeOf, type Store } from './humanTown';
import { has } from './techTree';
import { standing } from './humanWorks';
import { surface, waterRow, watering } from './irrigation';

/** Whether water is coming down the pipes. */
export const pumped = (store: Store): boolean => has(store, 'pump') && standing(store, 'power') && (store.pump ?? -1) >= 0;

/** A good drink, and the water skin filled. */
export function atTap(b: NonNullable<Entity['body']>): void {
  b.thirst = 2;
  b.flask = 2;
  b.sip = 100;
  b.drank = true;
}

/** The water nearest the houses: a pipe does not mind hills on the way. */
function source(grid: Grid, near: number, floor: number): number {
  for (let k = 0; k < grid.width; k++) {
    if (near - k >= 0 && waterRow(grid, near - k, floor) >= 0) return near - k;
    if (near + k < grid.width && waterRow(grid, near + k, floor) >= 0) return near + k;
  }
  return -1;
}

/** Called every ten ticks. */
export function pumpStep(grid: Grid, people: Entity[], tick: number): void {
  const store = storeOf(grid);
  if (!has(store, 'pump') || !standing(store, 'power')) {
    store.pump = undefined;
    return;
  }
  const housed = people.flatMap((e) => (e.body?.kind === 'human' && e.body.alive && e.body.home !== undefined && e.body.homeY !== undefined && (e.body.built ?? 0) >= HOUSE_COST ? [e.body] : []));
  if (!housed.length) return;
  const floor = housed[0].homeY!;
  const now = store.pump;
  // a pond that has gone dry is given up for another
  if (now === undefined || now < 0 ? tick % 600 === 0 || now === undefined : waterRow(grid, now, floor) < 0) store.pump = source(grid, housed[0].home! + DOOR_X, floor);
  if (!pumped(store)) return;
  for (const b of housed) {
    (store.jars ??= {})[b.home!] = JAR;
    const p = b.pts[2];
    if ((b.thirst ?? 0) > 30 && Math.abs(p.x - b.home! - DOOR_X) < 9 && Math.abs(p.y - b.homeY!) < 14) atTap(b);
  }
}

type Ctx = CanvasRenderingContext2D;

const stroke = (c: Ctx, colour: string, wide: number, ...p: number[]): void => {
  c.strokeStyle = colour;
  c.lineWidth = wide;
  c.beginPath();
  c.moveTo(p[0], p[1]);
  for (let k = 2; k < p.length; k += 2) c.lineTo(p[k], p[k + 1]);
  c.stroke();
};
const box = (c: Ctx, colour: string, x: number, y: number, w: number, h: number): void => {
  c.fillStyle = colour;
  c.fillRect(x, y, w, h);
};

export function drawWaterworks(c: Ctx, grid: Grid, store: Store, people: Entity[], tick: number, sx: number, sy: number): void {
  if (!pumped(store)) return;
  const from = store.pump!;
  const homes = new Map<number, { floor: number; drinking: boolean }>();
  for (const { body: b } of people) {
    if (b?.kind !== 'human' || b.home === undefined || b.homeY === undefined || (b.built ?? 0) < HOUSE_COST) continue;
    const here = homes.get(b.home) ?? { floor: b.homeY, drinking: false };
    here.drinking ||= (b.sip ?? 0) > 0 && Math.abs(b.pts[2].x - b.home - DOOR_X) < 9;
    homes.set(b.home, here);
  }
  if (!homes.size) return;
  const floor = [...homes.values()][0].floor;
  const field = store.field;
  const taps = [...homes.keys()].map((h) => h + DOOR_X + 4);
  const ends = [from, ...taps, ...(field ? [field.x, field.x + field.wide - 1] : [])];
  const lo = Math.max(0, Math.min(...ends));
  const hi = Math.min(grid.width - 1, Math.max(...ends));
  c.save();
  c.scale(sx, sy);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  // the main, buried a little way under the ground
  const path: number[] = [];
  let level = floor;
  for (let x = lo; x <= hi; x++) {
    // it follows the earth, not whatever is built on it
    const y = surface(grid, x, level);
    const id = y >= 0 ? grid.type[y * grid.width + x] : MAT.EMPTY;
    if (id === MAT.SOIL || id === MAT.WET_SOIL || id === MAT.SAND) level = y;
    path.push(x + 0.5, level + 3.2);
  }
  if (path.length >= 4) {
    stroke(c, '#3c4452', 1.4, ...path);
    stroke(c, '#8fa3bd', 0.5, ...path);
  }
  for (const [h, at] of homes) {
    const x = h + DOOR_X + 4.5;
    stroke(c, '#8fa3bd', 0.6, x, at.floor + 3.2, x, at.floor - 4, x - 1.4, at.floor - 4, x - 1.4, at.floor - 3.2);
    box(c, '#c8433a', x - 0.5, at.floor - 5, 1, 0.8);
    if (at.drinking) stroke(c, '#7cc0ff', 0.45, x - 1.4, at.floor - 2.8 + (tick % 12) / 8, x - 1.4, at.floor - 2 + (tick % 12) / 8);
  }
  if (field && watering(tick) >= 0) {
    for (let x = field.x + 2; x < field.x + field.wide; x += 6) {
      const top = field.floor - 7;
      stroke(c, '#8fa3bd', 0.4, x, field.floor, x, top);
      for (let k = 0; k < 8; k++) {
        const t = ((tick / 24 + k / 8) % 1) * 2 - 1;
        box(c, 'rgba(150,205,255,0.9)', x + t * 3.5, top - 2 + t * t * 4, 0.45, 0.45);
      }
    }
  }
  // the pump house on the bank, fed by a wire from the power station
  const side = from > lo + (hi - lo) / 2 ? -1 : 1;
  const at = Math.max(0, Math.min(grid.width - 8, from + (side > 0 ? 3 : -9)));
  const ground = surface(grid, at + 3, floor);
  const water = waterRow(grid, from, floor);
  if (ground >= 0 && water >= 0) {
    const power = store.works?.find((w) => w.kind === 'power');
    if (power) {
      const px = power.x + 9;
      stroke(c, '#20242c', 0.25, px, power.floor - 17, (px + at + 3) / 2, Math.min(power.floor, ground) - 12, at + 3, ground - 7);
    }
    const mouth = side > 0 ? at : at + 6;
    stroke(c, '#3c4452', 1.2, mouth, ground - 1.5, from + 0.5, ground - 1.5, from + 0.5, water + 1.5);
    stroke(c, '#3c4452', 1.2, at + 3, ground, at + 3, ground + 3.2);
    box(c, '#b9c2cf', at, ground - 5, 6, 5);
    box(c, '#c8433a', at - 0.6, ground - 6.4, 7.2, 1.6);
    box(c, '#2b3038', at + 3.8, ground - 3, 1.6, 3);
    const spin = tick / 5;
    for (let k = 0; k < 3; k++) {
      const a = spin + (k * Math.PI * 2) / 3;
      stroke(c, '#2b3038', 0.4, at + 2, ground - 2.6, at + 2 + Math.cos(a) * 1.4, ground - 2.6 + Math.sin(a) * 1.4);
    }
  }
  c.restore();
}
