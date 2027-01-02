import { spend } from './loose';
import { built, has, known } from './techTree';
/**
 * Wheat, the windmill and the order a town sees to its needs:
 * water, then food, then a roof for everyone, then bread of its own.
 */
import { BodyState, Entity, MAT, MatId } from '../types/sandbox';
import type { Grid } from './grid';
import type { XorShift32 } from './rng';
import { PART } from './plantShape';
import { storeOf, type Store, type TownNeed } from './humanTown';
import { brokenRow, buildingPlot, canWalk, floorOf, HOUSE_COST, raiseRow } from './humanLife';
import type { Goal } from './humanLife';
import { hallSite } from './humanPurpose';

export const MILL_WIDE = 11;
export const MILL_ROWS = 21;
const FIELD_WIDE = [22, 16, 10];
const GAP = 3;
const GRAIN_LIMIT = 30;
const BREAD_LIMIT = 20;
/** Autumn is for laying by against the winter. */
const breadWanted = (s: Store): number => BREAD_LIMIT + (s.marks?.season === 'Autumn' || s.marks?.season === 'Winter' ? 20 : 0);

export function millRow(n: number): Array<[number, number]> {
  const cells: Array<[number, number]> = [];
  if (n >= MILL_ROWS - 4) {
    const inset = 2 + (n - (MILL_ROWS - 4));
    for (let dx = inset - 1; dx <= MILL_WIDE - inset; dx++) cells.push([dx, n % 2 ? PART.ROOF_DARK : PART.ROOF]);
    return cells;
  }
  const inset = Math.floor(n / 7);
  for (let dx = inset; dx < MILL_WIDE - inset; dx++) {
    let part: number = PART.BOARD;
    if (dx === inset || dx === MILL_WIDE - 1 - inset) part = PART.BEAM;
    else if (dx >= 4 && dx <= 6 && n < 7) part = PART.DOOR;
    else if (dx === 5 && n >= 9 && n <= 10) part = PART.WINDOW;
    cells.push([dx, part]);
  }
  return cells;
}

export const millDone = (s: Store): boolean => !!s.mill && s.mill.rows >= MILL_ROWS;

/** What the town is shortest of, most pressing first. */
export function townNeed(grid: Grid, people: Entity[]): TownNeed {
  const grown = people.filter((e) => e.body!.size === undefined).map((e) => e.body!);
  if (grown.length === 0) return 'none';
  if (grown.some((b) => (b.thirst ?? 0) > 70)) return 'water';
  if (grown.some((b) => (b.hunger ?? 0) > 70)) return 'food';
  if (grown.some((b) => (b.built ?? 0) < HOUSE_COST)) return 'shelter';
  return millDone(storeOf(grid)) ? 'none' : 'mill';
}

/** Ground set aside for the field and the mill: nothing else is built or planted there. */
export function reserved(grid: Grid, from: number, to: number): boolean {
  const s = storeOf(grid);
  const hit = (x: number, wide: number) => from < x + wide && to > x;
  return (!!s.field && hit(s.field.x, s.field.wide)) || (!!s.mill && hit(s.mill.x - 2, MILL_WIDE + 4));
}

/** Level open ground near x that nobody has marked out. */
function site(grid: Grid, people: Entity[], x: number, y: number, wide: number, tall: number, soil: boolean): { x: number; floor: number } | null {
  const taken = (wx: number) =>
    people.some((e) => {
      const b = e.body!;
      const hit = (from: number, w: number) => wx < from + w && wx + wide > from;
      return (b.home !== undefined && hit(b.home - 3, 23)) || (b.hallX !== undefined && hit(b.hallX - 3, 18)) || (b.wellX !== undefined && hit(b.wellX - 1, 8));
    });
  for (let r = 0; r <= 220; r++) {
    for (const s of [1, -1]) {
      const wx = x + r * s;
      const floor = buildingPlot(grid, wx, y, wide, tall, 1, true);
      if (floor < 0 || taken(wx) || !canWalk(grid, x, wx + (wide >> 1), y)) continue;
      let earth = true;
      for (let dx = 0; dx < wide && earth && soil; dx++) {
        const id = grid.type[floor * grid.width + wx + dx];
        earth = id === MAT.SOIL || id === MAT.WET_SOIL;
      }
      if (earth) return { x: wx, floor };
    }
  }
  return null;
}

/** One farmyard: the mill with the wheat growing beside it; apart only where ground is short. */
function markFarm(grid: Grid, s: Store, people: Entity[], x: number, y: number): void {
  if (!s.field && !s.mill) {
    for (const wide of FIELD_WIDE) {
      const spot = site(grid, people, x, y, MILL_WIDE + GAP + wide, MILL_ROWS + 4, true);
      if (!spot) continue;
      s.mill = { x: spot.x, floor: spot.floor, rows: 0 };
      s.field = { x: spot.x + MILL_WIDE + GAP, floor: spot.floor, wide };
      return;
    }
  }
  for (const wide of FIELD_WIDE) {
    const spot = !s.field && site(grid, people, x, y, wide, 10, true);
    if (spot) s.field = { ...spot, wide };
  }
  if (!s.mill && s.field) {
    const spot = site(grid, people, x, y, MILL_WIDE, MILL_ROWS + 4, false);
    if (spot) s.mill = { ...spot, rows: 0 };
  }
}

/** A column of the field with grown ears on it, or -1. */
function ripe(grid: Grid, s: Store, near: number): number {
  const f = s.field;
  if (!f) return -1;
  let best = -1;
  for (let x = f.x; x < f.x + f.wide; x++) {
    for (let h = 1; h <= 8; h++) {
      const i = (f.floor - h) * grid.width + x;
      if (grid.type[i] !== MAT.WHEAT || grid.seed[i] !== PART.CENTER) continue;
      if (best < 0 || Math.abs(x - near) < Math.abs(best - near)) best = x;
      break;
    }
  }
  return best;
}

/** A row of the field still to be sown, or -1. */
function bare(grid: Grid, s: Store): number {
  const f = s.field;
  if (!f) return -1;
  for (let x = f.x + 1; x < f.x + f.wide; x += 3) {
    const i = (f.floor - 1) * grid.width + x;
    const soil = grid.type[f.floor * grid.width + x];
    if (grid.type[i] === MAT.EMPTY && (soil === MAT.SOIL || soil === MAT.WET_SOIL)) return x;
  }
  return -1;
}

/** Field and mill work for someone whose own thirst and hunger are seen to. */
const grainRoom = (s: Store): number => GRAIN_LIMIT + (built(s, 'granary') ? 20 : 0);

export function farmWork(
  grid: Grid, b: BodyState, x: number, y: number, people: Entity[],
  pick: (goal: Goal, to: number) => boolean, fetch: () => boolean
): boolean {
  if (b.size !== undefined) return false;
  const s = storeOf(grid);
  // before the Neolithic there is only what grows wild
  if (!has(s, 'farming')) return false;
  // land is only marked out once every roof is up, so houses come first
  const housed = people.every((e) => e.body!.size !== undefined || (e.body!.built ?? 0) >= HOUSE_COST);
  if (!s.field || !s.mill) {
    if (!housed || b.job !== 'farmer') return false;
    // the meeting place keeps its ground: it is marked out first
    hallSite(grid, b, people, y);
    markFarm(grid, s, people, x, y);
    if (!s.field) return false;
  }
  const farmer = b.job === 'farmer';
  const eating = farmer || b.job === 'gatherer';
  // a full armful goes to the mill before any more is cut
  if (s.mill && (b.sheaf ?? 0) >= 4 && pick('deliver', s.mill.x + 5)) return true;
  if (eating && s.grain < grainRoom(s)) {
    const x1 = ripe(grid, s, x);
    if (x1 >= 0 && pick('reap', x1)) return true;
  }
  if (s.mill && (b.sheaf ?? 0) > 0 && pick('deliver', s.mill.x + 5)) return true;
  // nothing is sown in the snow
  if (farmer && !b.winter) {
    const x1 = bare(grid, s);
    if (x1 >= 0 && pick('sow', x1)) return true;
  }
  const m = s.mill;
  if (!m) return false;
  if (m.rows < MILL_ROWS || brokenRow(grid, m.x, m.floor, MILL_ROWS, millRow) >= 0) {
    if ((b.wood ?? 0) + (b.stone ?? 0) > 0) return pick('mill', m.x + 5);
    return fetch();
  }
  if (s.grain > 0 && s.food < breadWanted(s)) return pick('grind', m.x + 5);
  return false;
}

export const isFarmGoal = (goal: string | undefined): boolean =>
  goal === 'sow' || goal === 'reap' || goal === 'deliver' || goal === 'mill' || goal === 'grind' || goal === 'bread';

/** One stroke of field or mill work, once they are there. */
export function doFarm(grid: Grid, b: BodyState, rng: XorShift32, water: () => boolean): void {
  const s = storeOf(grid);
  const done = () => {
    b.goal = undefined;
    b.to = undefined;
    b.act = undefined;
  };
  b.act = 'work';
  if (b.goal === 'sow') {
    const f = s.field;
    if (f && b.to !== undefined) {
      const i = f.floor * grid.width + b.to;
      if (grid.type[i] === MAT.SOIL && water()) grid.setCell(b.to, f.floor, MAT.WET_SOIL, rng);
      if (grid.type[i - grid.width] === MAT.EMPTY) {
        grid.setCell(b.to, f.floor - 1, MAT.SEED, rng);
        grid.data[i - grid.width] = 7;
        grid.wakeCell(b.to, f.floor - 1);
      }
    }
    return done();
  }
  if (b.goal === 'reap') {
    const f = s.field;
    let cut = 0;
    if (f && b.to !== undefined) {
      for (let cx = b.to - 1; cx <= b.to + 1; cx++) {
        for (let h = 1; h <= 9; h++) {
          const i = (f.floor - h) * grid.width + cx;
          if (grid.type[i] !== MAT.WHEAT) continue;
          grid.setCell(cx, f.floor - h, MAT.EMPTY as MatId, rng);
          grid.wakeCell(cx, f.floor - h);
          cut++;
        }
      }
    }
    if (cut > 2) b.sheaf = (b.sheaf ?? 0) + (b.job === 'farmer' ? 2 : 1) + ((b.knows ?? 0) & 16 ? 1 : 0) + known(s, 'baskets', 'farming', 'plough', 'ironplough', 'tractor', 'tractor', 'irrigation') + spend(s, 'ash');
    return done();
  }
  if (b.goal === 'deliver') {
    s.grain = Math.min(grainRoom(s), s.grain + (b.sheaf ?? 0));
    b.sheaf = 0;
    return done();
  }
  if (b.goal === 'mill') {
    const m = s.mill;
    if (!m) return done();
    const n = brokenRow(grid, m.x, m.floor, MILL_ROWS, millRow);
    const kind = (b.stone ?? 0) > 0 ? 'stone' : 'wood';
    if (n < 0) {
      m.rows = MILL_ROWS;
      return done();
    }
    if ((b[kind] ?? 0) <= 0 || !raiseRow(grid, m.x, m.floor, n, millRow, rng, kind === 'stone' ? MAT.STONE : MAT.WOOD)) return done();
    b[kind] = b[kind]! - 1;
    m.rows = Math.max(m.rows, n + 1);
    return;
  }
  if (b.goal === 'grind') {
    if (!millDone(s) || s.grain <= 0 || s.food >= breadWanted(s)) return done();
    s.grain--;
    s.food = Math.min(breadWanted(s), s.food + 2 + known(s, 'oven') + (built(s, 'bakery') ? 1 : 0) + (built(s, 'waterwheel') ? 1 : 0));
    return;
  }
  // bread eaten at the mill door
  if (s.food <= 0) return done();
  s.food--;
  b.hunger = Math.max(0, (b.hunger ?? 0) - 40);
  return done();
}
