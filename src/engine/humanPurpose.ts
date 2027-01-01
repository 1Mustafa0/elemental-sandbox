import { storeOf } from './humanTown';
import { isEvening } from './dayTicks';
import { reserved } from './humanFarm';
import { bondWith } from './humanBonds';
import { BodyState, Entity, MAT, type MatId } from '../types/sandbox';
import { Grid } from './grid';
import { XorShift32 } from './rng';
import { PART, PART_MIN } from './plantShape';
import { HOUSE_COST, brokenRow, buildingPlot, canWalk, floorOf, practise, raiseRow, workBeat, isTimber, seek, takeLogs, type Goal } from './humanLife';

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

/** Each person leans to one kind of work, and gets good at it. */
export const isBuilder = (ent: Entity): boolean => ent.id % 2 === 0;

export const hallDone = (grid: Grid, b: BodyState): boolean =>
  b.hallX !== undefined && b.hallY !== undefined && hallBuilt(grid, b.hallX, b.hallY) >= HALL_ROWS;

/** The three wants fade, faster for some people than others, so characters differ. */
export function feelWants(ent: Entity, b: BodyState): void {
  const share = (k: number) => 0.6 + ((ent.id * k) % 9) / 10;
  // born to one of them, and only dabbling in the other
  b.craft ??= (isBuilder(ent) ? 40 : 5) + ((ent.id * 37) % 15);
  b.green ??= (isBuilder(ent) ? 5 : 40) + ((ent.id * 53) % 15);
  b.company = Math.max(0, (b.company ?? 30 + ((ent.id * 41) % 40)) - 0.006 * share(5));
  b.worth = Math.max(0, (b.worth ?? 30 + ((ent.id * 23) % 40)) - 0.004 * share(7));
  b.growth = Math.max(0, (b.growth ?? 30 + ((ent.id * 61) % 40)) - 0.005 * share(4));
}

const others = (ent: Entity, people: Entity[]): Entity[] =>
  people.filter((o) => o !== ent && o.kind === 'walker' && o.body?.kind === 'human' && o.body.alive && !o.body.swim);

const unhoused = (o: Entity): boolean => (o.body!.built ?? 0) < HOUSE_COST;

/** Where the pavilion goes: wherever it was started, else level ground near home. */
export function hallSite(grid: Grid, b: BodyState, people: Entity[], y: number): boolean {
  // homes come first: no public building while a neighbour still needs the ground for one
  // (children live under their parents' roof)
  if (people.some((o) => o.kind === 'walker' && o.body?.alive && o.body.size === undefined && (o.body.built ?? 0) < HOUSE_COST)) return false;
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

/** Room for a young tree: another stands a crown's width away, none closer. */
const isGrove = (grid: Grid, i: number): boolean => {
  const x = i % grid.width;
  // never look past the edge of the row: that reads the far side of the world
  const tree = (d: number) => x + d >= 0 && x + d < grid.width && grid.type[i + d] === MAT.TREE;
  const near = (from: number, to: number) => {
    for (let d = from; d <= to; d++) if (tree(d) || tree(-d)) return true;
    return false;
  };
  // and no more than a small stand of them, or the village turns into a wood
  let trunks = 0;
  for (let c = i - x; c < i - x + grid.width; c++) if (grid.type[c] === MAT.TREE) trunks++;
  return trunks < 8 && near(15, 17) && !near(2, 14);
};

/** Bare soil near standing timber but clear of its crown, so the wood they cut grows back. */
function shootSpot(grid: Grid, x: number, y: number): number {
  for (let r = 1; r <= 200; r++) {
    for (const s of [-1, 1]) {
      const cx = x + r * s;
      const floor = floorOf(grid, cx, y);
      if (floor < 2 || reserved(grid, cx - 1, cx + 2)) continue;
      const soil = grid.type[floor * grid.width + cx];
      if ((soil !== MAT.SOIL && soil !== MAT.WET_SOIL) || grid.type[(floor - 1) * grid.width + cx] !== MAT.EMPTY) continue;
      const beside = isGrove(grid, (floor - 1) * grid.width + cx);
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
      if (floor < 2 || reserved(grid, cx - 1, cx + 2)) continue;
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
const plantingSpot = (grid: Grid, x: number, y: number, people: Entity[]): number => {
  const shoot = shootSpot(grid, x, y);
  const spot = shoot >= 0 ? shoot : flowerSpot(grid, x, y);
  // nothing goes in the ground that has been set aside for the pavilion
  const set = (o: Entity) => o.body?.hallX !== undefined && spot >= o.body.hallX - HALL_YARD - 2 && spot <= o.body.hallX + HALL_WIDE + HALL_YARD + 2;
  return people.some(set) ? -1 : spot;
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
    if (!hallSite(grid, b, people, y)) return false;
    if (hallBuilt(grid, b.hallX!, b.hallY!) >= HALL_ROWS && brokenRow(grid, b.hallX!, b.hallY!, HALL_ROWS, hallRow) < 0) return false;
    if ((b.wood ?? 0) < 1 && !takeLogs(grid, b)) return pick('wood', seek(grid, x, y, b.avoid, isTimber));
    return pick('project', b.hallX! + 5);
  };
  // work done, the evening is for sitting together
  const now = storeOf(grid).now ?? 0;
  const evening = isEvening(now) && !b.night;
  const wants: Array<['company' | 'worth' | 'growth', number]> = [
    ['company', evening ? Math.min(60, b.company ?? 100) : b.company ?? 100], ['worth', b.worth ?? 100], ['growth', b.growth ?? 100],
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
        // a friend is worth a longer walk
        const far = (p: Entity) => Math.abs(p.body!.pts[2].x - x) - bondWith(b, p.id);
        if (!best || far(o) < far(best)) best = o;
      }
      if (!best) continue;
      b.friend = best.id;
      const bx = Math.round(best.body!.pts[2].x);
      // once there is a pavilion, that is where people meet
      if (hallDone(grid, b) && canWalk(grid, x, b.hallX! + 5, y) && canWalk(grid, bx, b.hallX! + 5, y)) {
        const h = best.body!;
        h.goal = 'visit';
        h.friend = ent.id;
        h.to = b.hallX! + 9;
        h.best = undefined;
        h.stuck = 0;
        if (pick('visit', b.hallX! + 2)) return true;
      } else if (pick('visit', bx + (x < bx ? -6 : 6))) return true;
    } else if (want === 'worth') {
      // gardeners look to the green things first, builders to the timber
      if (!isBuilder(ent) && !others(ent, people).some(unhoused)) {
        const green = plantingSpot(grid, x, y, people);
        if (green >= 0 && pick('plant', green)) return true;
      }
      const needy = others(ent, people).find(unhoused);
      if (needy) {
        b.friend = needy.id;
        // timber first, then take it to them
        if ((b.wood ?? 0) < 4) {
          if (takeLogs(grid, b) || pick('wood', seek(grid, x, y, b.avoid, isTimber))) return true;
        } else if (pick('help', Math.round(needy.body!.pts[2].x))) return true;
      } else {
        // nobody needs a house: do something everyone benefits from
        if (raiseHall()) return true;
        const spot = plantingSpot(grid, x, y, people);
        if (spot >= 0 && pick('plant', spot)) return true;
      }
    } else {
      if (raiseHall()) return true;
      const spot = plantingSpot(grid, x, y, people);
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
    b.teaching = false;
    if (!h) return done();
    if (Math.abs(h.pts[2].x - b.pts[2].x) > 14) {
      // wait for them while they are on their way, but not for ever
      b.waited = (b.waited ?? 0) + 1;
      if (h.goal !== 'visit' || h.friend !== ent.id || b.waited > 900) {
        b.waited = 0;
        return done();
      }
      b.act = undefined;
      return 'stay';
    }
    b.waited = 0;
    // whoever knows a kind of work better passes it on
    for (const kind of ['craft', 'green'] as const) {
      if ((b[kind] ?? 0) <= (h[kind] ?? 0) + 15) continue;
      b.teaching = true;
      practise(h, kind, 0.02);
      b.worth = Math.min(100, (b.worth ?? 0) + 0.05);
    }
    ent.dir = h.pts[2].x >= b.pts[2].x ? 1 : -1;
    b.act = 'talk';
    b.company = Math.min(100, (b.company ?? 0) + 0.2);
    // the other one stops to chat unless something pressing is on
    if (h.goal === undefined || isPurpose(h.goal) || h.goal === 'farm') {
      h.goal = 'visit';
      h.friend = ent.id;
      h.to = Math.round(h.pts[2].x);
    }
    // nobody hurries away from an evening's talk
    return b.company >= 95 && !isEvening(storeOf(grid).now ?? 0) ? done() : 'stay';
  }

  b.act = 'work';
  if (ent.timer % workBeat(b, b.goal === 'plant' ? 'green' : 'craft', 34) !== 0) return 'stay';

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
    const n = brokenRow(grid, b.hallX, b.hallY, HALL_ROWS, hallRow);
    if (n < 0 || !raiseRow(grid, b.hallX, b.hallY, n, hallRow, rng)) return done();
    b.wood = (b.wood ?? 0) - 1;
    practise(b, 'craft', isBuilder(ent) ? 0.5 : 0.15);
    b.growth = Math.min(100, (b.growth ?? 0) + 8);
    b.worth = Math.min(100, (b.worth ?? 0) + 4);
    return b.wood > 0 && brokenRow(grid, b.hallX, b.hallY, HALL_ROWS, hallRow) >= 0 ? 'stay' : done();
  }

  // plant a young tree, or a flower
  if (b.to !== undefined) {
    const floor = floorOf(grid, b.to, Math.round(b.ay ?? b.pts[2].y));
    if (floor > 1 && grid.type[(floor - 1) * grid.width + b.to] === MAT.EMPTY) {
      const row = (floor - 1) * grid.width + b.to;
      const grove = isGrove(grid, row);
      grid.setCell(b.to, floor - 1, (grove ? MAT.TREE : MAT.FLOWER) as MatId, rng);
      if (grove) grid.seed[row] = PART.STEM;
      grid.wakeCell(b.to, floor - 1);
      practise(b, 'green', isBuilder(ent) ? 0.5 : 2);
      b.growth = Math.min(100, (b.growth ?? 0) + 35);
      b.worth = Math.min(100, (b.worth ?? 0) + 35);
    }
  }
  return done();
}
