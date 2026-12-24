import { BodyState, Entity, MAT, type MatId } from '../types/sandbox';
import { Grid } from './grid';
import { XorShift32 } from './rng';
import { PART, PART_MIN } from './plantShape';
import { MAT_STATE, STATE_GAS } from './materialsTable';
import { HOUSE_COST, buildingPlot, canWalk, floorOf, isPassablePlant, isTimber, seek, type Goal } from './humanLife';

/**
 * Where a person's life goes once thirst, hunger, rest and a roof are taken care of. Three
 * wants, after self-determination theory: company, being of use to others, and getting
 * something done that lasts. They are not a fixed ladder (research says people pursue them in
 * any order): whichever each person is most short of comes first.
 */

export const HALL_WIDE = 11;
/** A shared building may stand closer to the houses than they do to each other. */
const HALL_YARD = 3;
const HALL_POSTS = 11;
export const HALL_ROWS = HALL_POSTS + 4;

/** One row of the village pavilion: open posts, a deck, then a pitched roof. */
function hallRow(row: number): Array<[number, number]> {
  if (row < HALL_POSTS - 1) return [[0, PART.BEAM], [HALL_WIDE - 1, PART.BEAM], [5, PART.BEAM]];
  const cells: Array<[number, number]> = [];
  const r = row - HALL_POSTS;
  const from = r < 0 ? 0 : -2 + r * 2;
  const to = r < 0 ? HALL_WIDE - 1 : HALL_WIDE + 1 - r * 2;
  for (let dx = from; dx <= to; dx++) cells.push([dx, r < 0 ? PART.BEAM : r % 2 ? PART.ROOF_DARK : PART.ROOF]);
  return cells;
}

/** How many rows of the pavilion are standing, read from the world itself. */
export function hallBuilt(grid: Grid, x: number, floor: number): number {
  let n = 0;
  while (n < HALL_ROWS) {
    const [dx] = hallRow(n)[0];
    const cx = x + dx;
    const cy = floor - 1 - n;
    if (!grid.inBounds(cx, cy)) break;
    const i = cy * grid.width + cx;
    if (grid.type[i] !== MAT.WOOD || grid.seed[i] < PART_MIN) break;
    // a house has boards between its posts; the pavilion's sides are open
    const inside = grid.type[i + 2];
    if (n < HALL_POSTS - 1 && inside === MAT.WOOD) break;
    n++;
  }
  return n;
}

export const isPurpose = (goal: string | undefined): boolean =>
  goal === 'visit' || goal === 'help' || goal === 'project' || goal === 'plant';

/** The three wants fade, faster for some people than others, so characters differ. */
export function feelWants(ent: Entity, b: BodyState): void {
  const share = (k: number) => 0.6 + ((ent.id * k) % 9) / 10;
  b.company = Math.max(0, (b.company ?? 30 + ((ent.id * 41) % 40)) - 0.006 * share(5));
  b.worth = Math.max(0, (b.worth ?? 30 + ((ent.id * 23) % 40)) - 0.004 * share(7));
  b.growth = Math.max(0, (b.growth ?? 30 + ((ent.id * 61) % 40)) - 0.005 * share(4));
}

const others = (ent: Entity, people: Entity[]): Entity[] =>
  people.filter((o) => o !== ent && o.kind === 'walker' && o.body?.kind === 'human' && o.body.alive && !o.body.swim);

const unhoused = (o: Entity): boolean => (o.body!.built ?? 0) < HOUSE_COST;

/** Where the pavilion goes: wherever it was started, else level ground near home. */
function hallSite(grid: Grid, b: BodyState, people: Entity[], y: number): boolean {
  // homes come first: no public building while a neighbour still needs the ground for one
  if (people.some((o) => o.kind === 'walker' && o.body?.alive && (o.body.built ?? 0) < HOUSE_COST)) return false;
  if (b.hallX !== undefined && b.hallY !== undefined) {
    if (hallBuilt(grid, b.hallX, b.hallY) > 0 || buildingPlot(grid, b.hallX, y, HALL_WIDE, HALL_ROWS, HALL_YARD, true) >= 0) return true;
    b.hallX = undefined;
  }
  for (const o of people) {
    const h = o.body;
    if (h && h !== b && h.hallX !== undefined && h.hallY !== undefined && hallBuilt(grid, h.hallX, h.hallY) > 0) {
      b.hallX = h.hallX;
      b.hallY = h.hallY;
      return true;
    }
  }
  const from = b.home ?? Math.round(b.pts[2].x);
  for (let r = 0; r <= 140; r++) {
    for (const s of [-1, 1]) {
      const x = from + r * s;
      const floor = buildingPlot(grid, x, y, HALL_WIDE, HALL_ROWS, HALL_YARD, true);
      if (floor < 0 || !canWalk(grid, Math.round(b.pts[2].x), x + 6, y)) continue;
      b.hallX = x;
      b.hallY = floor;
      return true;
    }
  }
  return false;
}

/** Bare soil beside standing bamboo, so the grove they cut keeps growing. */
function shootSpot(grid: Grid, x: number, y: number): number {
  for (let r = 1; r <= 200; r++) {
    for (const s of [-1, 1]) {
      const cx = x + r * s;
      const floor = floorOf(grid, cx, y);
      if (floor < 2) continue;
      const soil = grid.type[floor * grid.width + cx];
      if ((soil !== MAT.SOIL && soil !== MAT.WET_SOIL) || grid.type[(floor - 1) * grid.width + cx] !== MAT.EMPTY) continue;
      const beside = [-3, -2, 2, 3].some((d) => grid.type[(floor - 1) * grid.width + cx + d] === MAT.BAMBOO);
      const room = grid.type[(floor - 1) * grid.width + cx - 1] === MAT.EMPTY && grid.type[(floor - 1) * grid.width + cx + 1] === MAT.EMPTY;
      if (beside && room && canWalk(grid, x, cx, y)) return cx;
    }
  }
  return -1;
}

/** Open soil for a flower, as long as the village is not already full of them. */
function flowerSpot(grid: Grid, x: number, y: number): number {
  let near = 0;
  let spot = -1;
  for (let r = 1; r <= 90; r++) {
    for (const s of [-1, 1]) {
      const cx = x + r * s;
      const floor = floorOf(grid, cx, y);
      if (floor < 2) continue;
      const row = (floor - 1) * grid.width;
      if (grid.type[row + cx] === MAT.FLOWER) near++;
      const soil = grid.type[floor * grid.width + cx];
      if (spot >= 0 || (soil !== MAT.SOIL && soil !== MAT.WET_SOIL)) continue;
      // well apart: flowers spread on their own
      const clear = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6].every((d) => grid.type[row + cx + d] === MAT.EMPTY);
      if (clear && canWalk(grid, x, cx, y)) spot = cx;
    }
  }
  return near < 6 ? spot : -1;
}

/** Replant the grove first; otherwise brighten the village. */
const plantingSpot = (grid: Grid, x: number, y: number): number => {
  const shoot = shootSpot(grid, x, y);
  return shoot >= 0 ? shoot : flowerSpot(grid, x, y);
};

/** Pick the want they are shortest of that can actually be acted on. */
export function choosePurpose(
  grid: Grid, ent: Entity, b: BodyState, x: number, y: number, people: Entity[],
  pick: (goal: Goal, to: number) => boolean
): boolean {
  // finish what was started
  if (isPurpose(b.goal) && b.to !== undefined) return true;
  // building for everyone satisfies both the wish to be useful and to achieve something
  const raiseHall = (): boolean => {
    if (!hallSite(grid, b, people, y) || hallBuilt(grid, b.hallX!, b.hallY!) >= HALL_ROWS) return false;
    if ((b.wood ?? 0) < 1) return pick('wood', seek(grid, x, y, b.avoid, isTimber));
    return pick('project', b.hallX! + 5);
  };
  const wants: Array<['company' | 'worth' | 'growth', number]> = [
    ['company', b.company ?? 100], ['worth', b.worth ?? 100], ['growth', b.growth ?? 100],
  ];
  wants.sort((p, q) => p[1] - q[1]);
  for (const [want, level] of wants) {
    if (level > 70) break;
    if (want === 'company') {
      let best: Entity | undefined;
      for (const o of others(ent, people)) {
        const h = o.body!;
        const free = h.goal === undefined || isPurpose(h.goal) || h.goal === 'farm';
        if (!free || !canWalk(grid, x, Math.round(h.pts[2].x), y)) continue;
        if (!best || Math.abs(h.pts[2].x - x) < Math.abs(best.body!.pts[2].x - x)) best = o;
      }
      if (!best) continue;
      b.friend = best.id;
      const bx = Math.round(best.body!.pts[2].x);
      if (pick('visit', bx + (x < bx ? -6 : 6))) return true;
    } else if (want === 'worth') {
      const needy = others(ent, people).find(unhoused);
      if (needy) {
        b.friend = needy.id;
        // timber first, then take it to them
        if ((b.wood ?? 0) < 4) {
          if (pick('wood', seek(grid, x, y, b.avoid, isTimber))) return true;
        } else if (pick('help', Math.round(needy.body!.pts[2].x))) return true;
      } else {
        // nobody needs a house: do something everyone benefits from
        if (raiseHall()) return true;
        const spot = plantingSpot(grid, x, y);
        if (spot >= 0 && pick('plant', spot)) return true;
      }
    } else {
      if (raiseHall()) return true;
      const spot = plantingSpot(grid, x, y);
      if (spot >= 0 && pick('plant', spot)) return true;
    }
  }
  return false;
}

/** What they do once there. */
export function doPurpose(grid: Grid, ent: Entity, b: BodyState, people: Entity[], rng: XorShift32): 'stay' {
  const done = () => {
    b.goal = undefined;
    b.to = undefined;
    b.act = undefined;
    return 'stay' as const;
  };
  const friend = others(ent, people).find((o) => o.id === b.friend);

  if (b.goal === 'visit') {
    const h = friend?.body;
    if (!h || Math.abs(h.pts[2].x - b.pts[2].x) > 14) return done();
    ent.dir = h.pts[2].x >= b.pts[2].x ? 1 : -1;
    b.act = 'talk';
    b.company = Math.min(100, (b.company ?? 0) + 0.2);
    // the other one stops to chat unless something pressing is on
    if (h.goal === undefined || isPurpose(h.goal) || h.goal === 'farm') {
      h.goal = 'visit';
      h.friend = ent.id;
      h.to = Math.round(h.pts[2].x);
    }
    return b.company >= 95 ? done() : 'stay';
  }

  b.act = 'work';
  if (ent.timer % 30 !== 0) return 'stay';

  if (b.goal === 'help') {
    const h = friend?.body;
    if (!h || Math.abs(h.pts[2].x - b.pts[2].x) > 14 || (h.built ?? 0) >= HOUSE_COST) return done();
    h.wood = (h.wood ?? 0) + (b.wood ?? 0);
    b.wood = 0;
    b.worth = Math.min(100, (b.worth ?? 0) + 50);
    b.company = Math.min(100, (b.company ?? 0) + 15);
    return done();
  }

  if (b.goal === 'project') {
    if (b.hallX === undefined || b.hallY === undefined || (b.wood ?? 0) < 1) return done();
    const n = hallBuilt(grid, b.hallX, b.hallY);
    if (n >= HALL_ROWS) return done();
    const wy = b.hallY - 1 - n;
    for (const [dx, part] of hallRow(n)) {
      const wx: number = b.hallX + dx;
      if (!grid.inBounds(wx, wy)) continue;
      const i = wy * grid.width + wx;
      const id = grid.type[i];
      if (id === MAT.EMPTY || MAT_STATE[id] === STATE_GAS || isPassablePlant(id)) {
        grid.setCell(wx, wy, MAT.WOOD as MatId, rng);
        grid.seed[i] = part;
        grid.wakeCell(wx, wy);
      }
    }
    b.wood = (b.wood ?? 0) - 1;
    b.growth = Math.min(100, (b.growth ?? 0) + 8);
    b.worth = Math.min(100, (b.worth ?? 0) + 4);
    return b.wood > 0 && n + 1 < HALL_ROWS ? 'stay' : done();
  }

  // plant a bamboo shoot, or a flower
  if (b.to !== undefined) {
    const floor = floorOf(grid, b.to, Math.round(b.ay ?? b.pts[2].y));
    if (floor > 1 && grid.type[(floor - 1) * grid.width + b.to] === MAT.EMPTY) {
      const row = (floor - 1) * grid.width + b.to;
      const grove = [-3, -2, 2, 3].some((d) => grid.type[row + d] === MAT.BAMBOO);
      grid.setCell(b.to, floor - 1, (grove ? MAT.BAMBOO : MAT.FLOWER) as MatId, rng);
      grid.wakeCell(b.to, floor - 1);
      b.growth = Math.min(100, (b.growth ?? 0) + 35);
      b.worth = Math.min(100, (b.worth ?? 0) + 35);
    }
  }
  return done();
}
