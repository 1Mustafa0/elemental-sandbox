/**
 * Rope rescue: somebody who has fallen into a pit they cannot climb out of, or is stuck out in
 * deep water, is hauled up by whoever can reach the edge. With nobody to call, they get a rope
 * over the edge themselves in the end.
 */
import { type BodyState, type Entity } from '../types/sandbox';
import type { Grid } from './grid';
import { MAT_STATE, STATE_LIQUID } from './materialsTable';
import { inMine } from './humanDig';
import { canWalk, isWall } from './humanGround';
import { place, haul } from './humanSwim';
import { storeOf } from './humanTown';
import { inBore } from './settle';

/** Longest throw of the rope, sideways and up. */
const REACH = 45;
const DEPTH = 50;
/** Ticks in trouble before anyone runs for a rope, and before the victim manages alone. */
const CALL = 120;
/** Someone swimming across on purpose is given longer to make it. */
const CROSSING = 420;
const ALONE = 700;
const HAUL_TICKS = 110;

const wet = (grid: Grid, x: number, y: number): boolean => grid.inBounds(x, y) && MAT_STATE[grid.type[y * grid.width + x]] === STATE_LIQUID;
const solid = (grid: Grid, x: number, y: number): boolean => !grid.inBounds(x, y) || isWall(grid, x, y);

/** Walled in on both sides by more than a person can step up. `row` is where their feet are. */
export function trapped(grid: Grid, x: number, row: number): boolean {
  return [-1, 1].every((d) => {
    let level = row;
    for (let k = 1; k <= 30; k++) {
      let up = 0;
      while (up <= 3 && solid(grid, x + d * k, level - up)) up++;
      if (up > 3) return true;
      level -= up;
      while (level < grid.height - 1 && !solid(grid, x + d * k, level + 1)) level++;
    }
    return false;
  });
}

export interface Rim {
  /** where the helper stands, and the row of the ground there */
  edge: number;
  top: number;
  side: 1 | -1;
}

/** The firm edges to throw from, looking along `row` each way, nearest first. */
export function findRims(grid: Grid, x: number, row: number): Rim[] {
  const found: Array<Rim & { far: number }> = [];
  for (const side of [-1, 1] as const) {
    for (let k = 1; k <= REACH; k++) {
      const cx = x + side * k;
      if (!grid.inBounds(cx, row) || !solid(grid, cx, row)) continue;
      let top = row;
      while (top > 0 && row - top <= DEPTH && solid(grid, cx, top - 1)) top--;
      const edge = cx + side * 3;
      // there has to be somewhere dry to stand, with room above it
      let firm = grid.inBounds(edge, top) && solid(grid, edge, top);
      for (let h = 1; h <= 10 && firm; h++) firm = !solid(grid, edge, top - h) && !wet(grid, edge, top - h);
      if (firm && row - top <= DEPTH) found.push({ edge, top, side, far: k });
      break;
    }
  }
  // nothing may be overhead between the victim and the edge's height
  return found
    .filter((r) => {
      for (let y = r.top - 8; y < row - 8; y++) if (solid(grid, x, y)) return false;
      return true;
    })
    .sort((a, b) => a.far - b.far);
}

const release = (people: Entity[], victim: number): void => {
  for (const e of people) {
    const o = e.body;
    if (o?.saving !== victim) continue;
    o.saving = undefined;
    if (o.goal === 'rope') o.goal = undefined;
  }
};

/** One tick for one person. Returns true while the rope has hold of them. */
export function ropeStep(ent: Entity, b: BodyState, grid: Grid, people: Entity[]): boolean {
  const pelvis = b.pts[2];
  const r = b.rope;
  if (r?.p !== undefined) {
    const p = ++r.p / HAUL_TICKS;
    const stand = r.top - 6;
    const neckUp = stand - 3.35;
    // straight up the rope first, then over the lip
    const y = p < 0.7 ? r.y0 + (neckUp - r.y0) * (p / 0.7) : neckUp;
    const x = p < 0.7 ? r.x0 : r.x0 + (r.edge - r.x0) * ((p - 0.7) / 0.3);
    place(b, grid, x, y, r.side, haul(Math.min(1, p)), 0.3, true);
    b.swim = undefined;
    b.cross = undefined;
    b.stun = 0;
    if (p >= 1) {
      b.ax = r.edge;
      b.ay = stand;
      b.rise = 0.2;
      b.peak = undefined;
      b.rope = undefined;
      b.plight = 0;
      release(people, ent.id);
    }
    return true;
  }
  if (ent.timer % 15 !== 0) return false;
  const x = Math.round(pelvis.x);
  const y = Math.round(pelvis.y);
  let row = -1;
  if (b.swim) {
    // the water's surface is the line the bank is looked for along
    row = Math.round(b.pts[1].y);
    while (row > 0 && wet(grid, x, row - 1)) row--;
    while (row < grid.height - 1 && !wet(grid, x, row)) row++;
  } else if (!b.swim && !inMine(grid, x, y + 6) && !inBore(storeOf(grid), x, y)) {
    let floor = y;
    while (floor < grid.height - 1 && floor < y + 10 && !solid(grid, x, floor + 1)) floor++;
    if (solid(grid, x, floor + 1) && trapped(grid, x, floor)) row = floor - 3;
  }
  if (row < 0) {
    if (b.plight || b.rope) release(people, ent.id);
    b.plight = 0;
    b.rope = undefined;
    return false;
  }
  b.plight = (b.plight ?? 0) + 15;
  if (!b.rope && b.plight < (b.swim && b.cross !== undefined ? CROSSING : CALL)) return false;
  const able = (e: Entity): boolean => {
    const o = e.body;
    if (e.id === ent.id || e.kind !== 'walker' || !o?.alive || o.size !== undefined || o.swim || o.plight || o.stun) return false;
    return o.saving === undefined || o.saving === ent.id;
  };
  const can = (e: Entity, rim: Rim): boolean => {
    if (!able(e)) return false;
    const o = e.body!;
    const ox = Math.round(o.pts[2].x);
    const oy = Math.round(o.pts[2].y);
    return (ox - rim.edge) * rim.side >= -3 && Math.abs(oy + 6 - rim.top) <= 8 && canWalk(grid, ox, rim.edge, oy);
  };
  const rims = findRims(grid, x, row);
  // the edge somebody can get to, else whichever is nearest
  const rim = rims.find((r) => people.some((e) => can(e, r))) ?? rims[0];
  if (!rim) {
    release(people, ent.id);
    b.rope = undefined;
    return false;
  }
  const gap = (e: Entity) => Math.abs(e.body!.pts[2].x - rim.edge);
  const helper = people.find((e) => e.body?.saving === ent.id && can(e, rim)) ?? people.filter((e) => can(e, rim)).sort((a, c) => gap(a) - gap(c))[0];
  b.rope = { edge: rim.edge, top: rim.top, side: rim.side, x0: pelvis.x, y0: b.pts[1].y, by: helper?.id };
  if (helper) {
    const o = helper.body!;
    o.saving = ent.id;
    o.goal = 'rope';
    o.to = rim.edge;
    o.act = undefined;
  }
  if ((helper && gap(helper) <= 5) || (!helper && b.plight >= ALONE)) b.rope.p = 0;
  return false;
}

/** The peg at the edge, the rope down to whoever is in trouble, and up to whoever is pulling. */
export function drawRescueRopes(c: CanvasRenderingContext2D, people: Entity[], sx: number, sy: number): void {
  for (const e of people) {
    const b = e.body;
    const r = b?.rope;
    // the rope is out once somebody is there to hold it
    if (!b || !r || r.p === undefined) continue;
    const peg = { x: (r.edge - r.side * 2) * sx, y: r.top * sy };
    const neck = b.pts[1];
    c.save();
    c.lineCap = 'round';
    c.strokeStyle = '#c99b5c';
    c.lineWidth = Math.max(1.5, sx * 0.55);
    c.beginPath();
    c.moveTo(neck.x * sx, neck.y * sy);
    c.lineTo(peg.x, peg.y);
    const helper = people.find((o) => o.id === r.by)?.body;
    if (helper) c.lineTo(helper.pts[2].x * sx, (helper.pts[2].y - 1) * sy);
    c.stroke();
    c.strokeStyle = '#6b4a2e';
    c.lineWidth = Math.max(2, sx * 0.8);
    c.beginPath();
    c.moveTo(peg.x, peg.y);
    c.lineTo(peg.x, peg.y - 3 * sy);
    c.stroke();
    c.restore();
  }
}
