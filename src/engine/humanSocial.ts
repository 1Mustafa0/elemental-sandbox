import { BodyState, Entity } from '../types/sandbox';
import { Grid } from './grid';
import { bankOn, surfaceAt } from './humanSwim';

/**
 * People look out for each other: they shout a warning when they run from danger, and help
 * someone in trouble in the water from the bank (reach, don't jump in).
 */

const HEARING = 60;
/** How far out an outstretched arm helps. */
const REACH = 9;

export function lookAfterOthers(ent: Entity, b: BodyState, grid: Grid, all: Entity[], pace: number): number {
  const me = b.pts[2];
  // a fresh fright: tell those nearby which way not to go
  if (b.panic === 90) {
    for (const other of all) {
      const o = other.body;
      if (other === ent || !o || o.kind !== 'human' || !o.alive || o.swim) continue;
      if (Math.abs(o.pts[2].x - me.x) > HEARING || Math.abs(o.pts[2].y - me.y) > 16 || (o.panic ?? 0) > 0) continue;
      o.panic = 80;
      other.dir = ent.dir;
    }
  }
  if (b.act === 'reach') b.act = undefined;
  // someone busy saving themselves cannot help anyone
  if (b.onFire || (b.panic ?? 0) > 0 || b.health < 40 || b.size !== undefined || b.groundTimer >= 3) return pace;

  for (const other of all) {
    const o = other.body;
    if (other === ent || !o || o.kind !== 'human' || !o.alive || !o.swim || !o.help) continue;
    const dx = o.swim.x - me.x;
    if (Math.abs(dx) > 90) continue;
    const side = dx >= 0 ? 1 : -1;
    const x = Math.round(o.swim.x);
    const surface = surfaceAt(grid, x, o.swim.y);
    if (surface < 0 || me.y > surface) continue;
    // the bank on our side of them
    const bank = bankOn(grid, x, surface, -side, 14);
    if (!bank) continue;
    const spot = bank.x - side * 1;
    b.act = undefined;
    if (Math.abs(spot - me.x) > 2) {
      ent.dir = spot > me.x ? 1 : -1;
      // never past the edge after them
      return 1.4;
    }
    ent.dir = side;
    b.act = 'reach';
    // a hand, or a pole held out: they can make for it and be pulled up
    o.helped = 30;
    o.cross = -side;
    if (Math.abs(o.swim.x - bank.edge) <= REACH) o.resting = false;
    return 0;
  }
  return pace;
}
