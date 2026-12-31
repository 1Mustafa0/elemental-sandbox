/** Houses: their rows of timber and stone, finding a plot, and what stands about a home. */
import { AGES, ageOf } from './techTree';
import { BodyState, Entity, MAT, type MatId } from '../types/sandbox';
import { Grid } from './grid';
import { MAT_STATE, STATE_GAS } from './materialsTable';
import { PART, PART_MIN } from './plantShape';
import { WELL_ROWS, WELL_SPRING } from './humanInvent';
import { XorShift32 } from './rng';
import { canWalk, floorOf, isPassablePlant, isTinder } from './humanGround';
import { isWild } from './frontier';
import { onWork } from './humanWorks';
import { reserved } from './humanFarm';
import { storeOf } from './humanTown';

/**
 * A house: two posts, a boarded back wall with a door and a window, and a pitched roof.
 * It goes up one row at a time; each row costs a load of timber.
 */
export const WIDE = 17;

const WALL = 13;

export const EAVE = 2;

const ROOF_ROWS = 6;

export const HOUSE_COST = WALL + ROOF_ROWS;

export function houseRow(row: number): Array<[number, number]> {
  const cells: Array<[number, number]> = [];
  if (row < WALL) {
    for (let dx = 0; dx < WIDE; dx++) {
      let part: number = PART.BOARD;
      if (dx === 0 || dx === WIDE - 1 || row === WALL - 1) part = PART.BEAM;
      else if (dx >= 3 && dx <= 7 && row < 11) part = dx === 6 && row === 5 ? PART.WINDOW : PART.DOOR;
      else if (dx >= 10 && dx <= 13 && row >= 5 && row <= 8) part = dx === 11 || row === 6 ? PART.BEAM : PART.WINDOW;
      cells.push([dx, part]);
    }
  } else {
    const r = row - WALL;
    const from = -EAVE + Math.round(r * 1.9);
    const to = WIDE - 1 + EAVE - Math.round(r * 1.9);
    for (let dx = from; dx <= to; dx++) cells.push([dx, r % 2 ? PART.ROOF_DARK : PART.ROOF]);
  }
  return cells;
}

const clearable = (id: number): boolean =>
  id === MAT.EMPTY || id === MAT.ASH || MAT_STATE[id] === STATE_GAS || isPassablePlant(id);

/** The lowest row of something built that has lost timber, or -1 if it is whole. */
export function brokenRow(
  grid: Grid, x: number, floor: number, rows: number, row: (n: number) => Array<[number, number]>
): number {
  for (let n = 0; n < rows; n++) {
    for (const [dx] of row(n)) {
      const cx = x + dx;
      const cy = floor - 1 - n;
      if (grid.inBounds(cx, cy) && clearable(grid.type[cy * grid.width + cx])) return n;
    }
  }
  return -1;
}

/** Put (back) one row of timber wherever there is room for it. Fire has to be out first. */
export function raiseRow(
  grid: Grid, x: number, floor: number, n: number, row: (n: number) => Array<[number, number]>, rng: XorShift32, mat: number = MAT.WOOD
): boolean {
  const wy = floor - 1 - n;
  for (const [dx] of row(n)) {
    const i = wy * grid.width + x + dx;
    if (grid.inBounds(x + dx, wy) && (grid.type[i] === MAT.FIRE || grid.type[i] === MAT.BLUE_FIRE)) return false;
  }
  for (const [dx, part] of row(n)) {
    const wx: number = x + dx;
    if (!grid.inBounds(wx, wy)) continue;
    const i = wy * grid.width + wx;
    if (!clearable(grid.type[i])) continue;
    // doors and window frames are joinery, whatever the walls are made of
    const made = part === PART.DOOR || part === PART.WINDOW ? MAT.WOOD : mat;
    grid.setCell(wx, wy, made as MatId, rng);
    grid.seed[i] = part;
    grid.wakeCell(wx, wy);
  }
  return true;
}

/** The lowest wall row of a house that still has timber where stone could stand, or -1. */
export function timberWallRow(grid: Grid, x: number, floor: number): number {
  for (let n = 0; n < WALL; n++) {
    for (const [dx, part] of houseRow(n)) {
      const cx = x + dx;
      const cy = floor - 1 - n;
      if (part !== PART.DOOR && part !== PART.WINDOW && grid.inBounds(cx, cy) && grid.type[cy * grid.width + cx] === MAT.WOOD) return n;
    }
  }
  return -1;
}

/** Replace the timber of one wall row with stone. */
export function faceRow(grid: Grid, x: number, floor: number, n: number, rng: XorShift32): void {
  const wy = floor - 1 - n;
  for (const [dx, part] of houseRow(n)) {
    const i = wy * grid.width + x + dx;
    if (part === PART.DOOR || part === PART.WINDOW || !grid.inBounds(x + dx, wy) || grid.type[i] !== MAT.WOOD) continue;
    grid.setCell(x + dx, wy, MAT.STONE as MatId, rng);
    grid.seed[i] = part;
    grid.wakeCell(x + dx, wy);
  }
}

/** Walls go up in stone when there is stone; otherwise in whatever is carried. */
export const material = (b: BodyState, n: number): 'stone' | 'wood' =>
  ((n < WALL && (b.stone ?? 0) > 0) || (b.wood ?? 0) <= 0) && (b.stone ?? 0) > 0 ? 'stone' : 'wood';

/** People walk in and out of houses: built timber never shuts them in. */
export const isDoorway = (grid: Grid, i: number): boolean =>
  (grid.type[i] === MAT.WOOD || grid.type[i] === MAT.STONE) && grid.seed[i] >= PART_MIN && grid.seed[i] !== PART.PLANK;

/** The door of a house, as an offset from its left post. */
export const DOOR_X = 5;

/** Whoever's half-built house stands on this left post. */
export const ownerOf = (people: Entity[], home: number): BodyState | undefined =>
  people.find((e) => e.body?.alive && e.body.home === home && !!e.body.built && e.body.built < HOUSE_COST)?.body;

/** Level, clear ground for a house whose left post stands at x. Returns the floor row or -1. */
export function buildingPlot(grid: Grid, x: number, y: number, wide = WIDE, tall = HOUSE_COST, yard = EAVE + 4, clears = false): number {
  const floor = floorOf(grid, x, y);
  if (floor < tall + 2 || reserved(grid, x, x + wide)) return -1;
  const rest = storeOf(grid).cemetery;
  if (rest && x - yard < rest.x + rest.wide + 2 && x + wide + yard > rest.x - 2) return -1;
  const farm = storeOf(grid).grove;
  if (farm && x - yard < farm.x + farm.wide + 2 && x + wide + yard > farm.x - 2) return -1;
  if (storeOf(grid).graves?.some((g) => g.x > x - yard - 3 && g.x < x + wide + yard + 3)) return -1;
  // never on a bridge: there is nothing under the planks
  for (let cx = Math.max(0, x - yard); cx <= Math.min(grid.width - 1, x + wide + yard); cx++) {
    if (grid.seed[floor * grid.width + cx] === PART.PLANK) return -1;
  }
  // not in a hollow: a drained pool would fill up again. Drawn land is rarely flat all round,
  // so there the rule would leave nobody a roof
  for (let k = 1; !isWild(storeOf(grid)) && k <= 24; k++) {
    for (const cx of [x - yard - k, x + wide + yard + k]) {
      const beside = floorOf(grid, cx, y - 6);
      if (beside >= 0 && beside < floor - 2) return -1;
    }
  }
  // never over a public building
  if (onWork(storeOf(grid), x - EAVE, x + wide + EAVE)) return -1;
  // with a yard between neighbours
  for (let dx = -yard; dx < wide + yard; dx++) {
    const cx = x + dx;
    if (cx < 0 || cx >= grid.width) return -1;
    if (floorOf(grid, cx, y) !== floor) return -1;
    for (let h = 1; h <= tall; h++) {
      const id = grid.type[(floor - h) * grid.width + cx];
      // not through someone's house, and not in the middle of a grove
      const lowPlant = clears && (id === MAT.FLOWER || id === MAT.VINE || id === MAT.MOSS);
      if (id !== MAT.EMPTY && id !== MAT.GRASS && id !== MAT.SEED && !lowPlant) return -1;
    }
  }
  return floor;
}

export function garden(grid: Grid, home: number, x0: number, y: number, skip: number | undefined): number {
  let green = 0;
  let spot = -1;
  for (let x = home + WIDE + 4; x <= home + WIDE + 26; x++) {
    if ((skip !== undefined && Math.abs(x - skip) < 6) || reserved(grid, x, x + 1)) continue;
    const floor = floorOf(grid, x, y);
    if (floor < 2) continue;
    const id = grid.type[floor * grid.width + x];
    const above = grid.type[(floor - 1) * grid.width + x];
    if (above !== MAT.EMPTY) {
      if (isPassablePlant(above)) green++;
      continue;
    }
    const tight = isPassablePlant(grid.type[(floor - 1) * grid.width + x - 1] ?? 0);
    if (spot < 0 && !tight && (id === MAT.SOIL || id === MAT.WET_SOIL) && canWalk(grid, x0, x, y)) spot = x;
  }
  return green < 7 ? spot : -1;
}

/** Ground that someone has already marked out for a house or the pavilion. */
export const claimed = (people: Entity[], wx: number): boolean =>
  people.some(
    (e) =>
      (e.body?.home !== undefined && wx + 8 > e.body.home && wx < e.body.home + 21) ||
      (e.body?.hallX !== undefined && wx + 8 > e.body.hallX - 3 && wx < e.body.hallX + 14)
  );

/** Whether a well already fills within reach of this house. */
export function wellNear(grid: Grid, home: number, floor: number): boolean {
  for (let x = Math.max(0, home - 30); x <= Math.min(grid.width - 1, home + 55); x++) {
    const i = floor * grid.width + x;
    if (grid.type[i] === MAT.STONE && grid.data[i] === WELL_SPRING) return true;
  }
  return false;
}

/** A clear, level spot near home for a well. */
export function beside(grid: Grid, b: BodyState, x: number, y: number, people: Entity[]): boolean {
  for (let r = 0; r <= 60; r++) {
    for (let s = -1; s <= 1; s += 2) {
      const wx = x + r * s;
      const floor = buildingPlot(grid, wx, y, 6, WELL_ROWS, 2, true);
      // nor where someone else has marked out a well of their own
      const spoken = people.some((e) => e.body !== b && e.body?.wellX !== undefined && Math.abs(e.body.wellX - wx) < 9);
      if (floor >= 0 && !spoken && !claimed(people, wx) && canWalk(grid, x, wx + 3, y)) {
        b.wellX = wx;
        b.wellY = floor;
        return true;
      }
    }
  }
  return false;
}

/** The nearest growth close enough to a house to carry fire to it, or -1. */
export function brush(grid: Grid, home: number, floor: number, skip: number | undefined): number {
  for (let dx = -7; dx <= HOUSE_SPAN + 2; dx++) {
    const x = home + dx;
    if (x < 0 || x >= grid.width || (dx >= 0 && dx < HOUSE_SPAN) || (skip !== undefined && Math.abs(x - skip) < 6)) continue;
    for (let h = 1; h <= 4; h++) if (floor - h >= 0 && isTinder(grid.type[(floor - h) * grid.width + x])) return x;
  }
  return -1;
}

const HOUSE_SPAN = 17;

export const isDoor = (o: BodyState | undefined, x: number | undefined): boolean =>
  o?.home !== undefined && (o.built ?? 0) >= HOUSE_COST && x === o.home + DOOR_X;

/** The nearest finished house of anyone, or -1. */
export function neighbourDoor(people: Entity[], x: number): number {
  let best = -1;
  for (const e of people) {
    const o = e.body;
    if (o?.home === undefined || (o.built ?? 0) < HOUSE_COST) continue;
    if (best < 0 || Math.abs(o.home + DOOR_X - x) < Math.abs(best - x)) best = o.home + DOOR_X;
  }
  return best;
}

/** Every house the village knows of, lived in or waiting. */
/** Loads of timber or stone it takes to bring a house up to date. */
export const RENOVATION = 8;

/** The next house wanting a builder: one with a hole in it, or else one behind the times. */
export function houseJob(grid: Grid, people: Entity[]): { x: number; floor: number; what: 'repair' | 'renovate' } | undefined {
  const store = storeOf(grid);
  const homes: Array<[number, number]> = [...homesOf(people), ...(store.vacant ?? []).map((v): [number, number] => [v.x, v.floor])];
  for (const [x, floor] of homes) if (brokenRow(grid, x, floor, HOUSE_COST, houseRow) >= 0) return { x, floor, what: 'repair' };
  const now = AGES.indexOf(ageOf(store));
  for (const [x, floor] of homes) if ((store.look?.[x] ?? now) < now) return { x, floor, what: 'renovate' };
  return undefined;
}

export function homesOf(people: Entity[]): Array<[number, number]> {
  return people.flatMap((e): Array<[number, number]> => {
    const o = e.body;
    return o?.home !== undefined && o.homeY !== undefined && (o.built ?? 0) >= HOUSE_COST ? [[o.home, o.homeY]] : [];
  });
}

/** Give a lived-in house back the marks that tell it apart from loose timber and rock. */
export function remarkHouses(grid: Grid, people: readonly Entity[]): void {
  for (const e of people) {
    const b = e.body;
    if (b?.home === undefined || b.homeY === undefined) continue;
    for (let n = 0; n < Math.min(HOUSE_COST, b.built ?? 0); n++) {
      for (const [dx, part] of houseRow(n)) {
        const x: number = b.home + dx;
        const y: number = b.homeY - 1 - n;
        if (!grid.inBounds(x, y)) continue;
        const i = y * grid.width + x;
        if ((grid.type[i] === MAT.WOOD || grid.type[i] === MAT.STONE) && grid.seed[i] < PART_MIN) grid.seed[i] = part;
      }
    }
  }
}
