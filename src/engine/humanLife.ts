import { mendJob, mendStroke } from './humanCollapse';
import { deposit, foot, isWild, levelPlot } from './frontier';
import { boreFor, boreStand, boreStroke, gradeColumn, gradeStroke, inBore, isSettled, ponds, type Span } from './settle';
import type { Store } from './humanTown';
import { fishable, fruitTree, pickFruit } from './forage';
import { isExpert } from './employment';
import { onSite, onWork, wantsWork } from './humanWorks';
import { buried, face, incline, inMine, mineHead, piled, porterLoad, strike } from './humanDig';
import { orderStroke } from './humanChief';
import { SOLVE_BEAT, canCut, cutWay, obstacle } from './humanSolve';
import { attendFuneral } from './humanBurial';
import { LOG_BURNS, goWithout, patientOf, tend } from './humanSurvival';
import { doFarm, farmWork, isFarmGoal, millDone, reserved } from './humanFarm';
import { BodyState, Entity, MAT, type MatId } from '../types/sandbox';
import { Grid } from './grid';
import { XorShift32 } from './rng';
import { PART, PART_MIN, isTrunkPart, settleTrees } from './plantShape';
import { choosePurpose, doPurpose, feelWants, isPurpose } from './humanPurpose';
import { MAT_STATE, STATE_EMPTY, STATE_GAS, STATE_POWDER, STATE_SOLID, heatQToCelsius } from './materialsTable';

/**
 * A person's everyday life: thirst, hunger and tiredness, and what they do about them.
 * They drink, eat, gather timber, put up a shelter, tend a small garden and sleep.
 */

import { FIREBREAK, TOOLS, WELL, WELL_ROWS, WELL_SPRING, wellRow } from './humanInvent';
import { COST, earthLoad, nextTool, stoneLoad, tier, woodLoad } from './humanTools';
import { REGROW_WAIT, STORE_LIMIT, layPlank, nextPlank, storeOf } from './humanTown';
import { built as builtWork, RAWS, SEAM, foodRoom, has, AGES, ageOf, isSeam, known, nextTech, openSteps, record, short, type Raw } from './techTree';
export type Goal = 'sow' | 'reap' | 'mill' | 'grind' | 'bread' | 'drink' | 'eat' | 'wood' | 'build' | 'farm' | 'sleep' | 'shelter' | 'visit' | 'help' | 'project' | 'plant' | 'repair' | 'follow' | 'flee' | 'douse' | 'dig' | 'invent' | 'clear' | 'craft' | 'store' | 'harvest' | 'bridge' | 'mine' | 'haul' | 'heal' | 'warm' | 'bury' | 'mourn' | 'pave' | 'tunnel' | 'climb' | 'drop' | 'cart' | 'raise' | 'deliver' | 'mend' | 'order' | 'renovate' | 'feast' | 'assist' | 'bore' | 'grade' | 'forage' | 'fish';

/**
 * A house: two posts, a boarded back wall with a door and a window, and a pitched roof.
 * It goes up one row at a time; each row costs a load of timber.
 */
const WIDE = 17;
const WALL = 13;
const EAVE = 2;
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
function timberWallRow(grid: Grid, x: number, floor: number): number {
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
function faceRow(grid: Grid, x: number, floor: number, n: number, rng: XorShift32): void {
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
const material = (b: BodyState, n: number): 'stone' | 'wood' =>
  ((n < WALL && (b.stone ?? 0) > 0) || (b.wood ?? 0) <= 0) && (b.stone ?? 0) > 0 ? 'stone' : 'wood';

/** Two kinds of know-how: working timber, and growing things. */
export type Craft = 'craft' | 'green';
/** Practice makes quicker: ticks between strokes of work. */
export const workBeat = (b: BodyState, kind: Craft, base: number): number => base - Math.floor((b[kind] ?? 0) / 10);
export const practise = (b: BodyState, kind: Craft, amount: number): void => {
  b[kind] = Math.min(100, (b[kind] ?? 0) + amount);
};

/** How far people can spot things. */
const SIGHT = 240;

/** People walk in and out of houses: built timber never shuts them in. */
export const isDoorway = (grid: Grid, i: number): boolean =>
  (grid.type[i] === MAT.WOOD || grid.type[i] === MAT.STONE) && grid.seed[i] >= PART_MIN && grid.seed[i] !== PART.PLANK;

/** The door of a house, as an offset from its left post. */
export const DOOR_X = 5;

/** Plants are walked past, not climbed over. */
export const isPassablePlant = (id: number): boolean =>
  id === MAT.GRASS || id === MAT.FLOWER || id === MAT.BAMBOO || id === MAT.TREE || id === MAT.WHEAT || id === MAT.VINE || id === MAT.SEED;

interface Axes {
  ux: number;
  uy: number;
}

/** Wild greens are eaten; flowers are only there to be looked at. */
const isFood = (grid: Grid, i: number): boolean => grid.type[i] === MAT.GRASS;
export const isTimber = (grid: Grid, i: number): boolean =>
  (grid.type[i] === MAT.WOOD && !isDoorway(grid, i) && grid.seed[i] !== PART.PLANK) ||
  grid.type[i] === MAT.BAMBOO ||
  (grid.type[i] === MAT.TREE && (grid.seed[i] < PART_MIN || isTrunkPart(grid.seed[i])));
/**
 * A tree comes down in one go: the whole trunk is taken at once, and the leaves it carried go
 * with it. Returns how many lengths of timber it gave.
 */
function fellTree(grid: Grid, rng: XorShift32, start: number): number {
  const w = grid.width;
  const cx = start % w;
  const trunk = (i: number): boolean => grid.type[i] === MAT.TREE && (grid.seed[i] < PART_MIN || isTrunkPart(grid.seed[i]));
  const found = new Set<number>([start]);
  for (const i of found) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const n = i + dy * w + dx;
        // stay with this trunk, not a neighbour whose boughs touch it
        if (n >= 0 && n < grid.size && Math.abs((n % w) - cx) <= 2 && trunk(n)) found.add(n);
      }
    }
  }
  // remember its shape, leaves and all, so that the stump can grow it again
  const shape = new Set<number>(found);
  for (const i of shape) {
    for (const n of [i - w, i + w, i - 1, i + 1]) {
      if (n >= 0 && n < grid.size && grid.type[n] === MAT.TREE && Math.abs((n % w) - cx) <= 9) shape.add(n);
    }
  }
  const store = storeOf(grid);
  const old = store.stumps?.find((s) => Math.abs(s.x - cx) <= 2);
  const cells = new Map<number, number>(old?.cells);
  for (const i of shape) cells.set(i, grid.seed[i]);
  store.stumps = (store.stumps ?? []).filter((s) => s !== old);
  store.stumps.push({ x: cx, wait: REGROW_WAIT, cells: [...cells].sort((p, q) => q[0] - p[0]) });
  for (const i of found) {
    grid.eraseCell(i % w, (i / w) | 0);
    grid.wakeCell(i % w, (i / w) | 0);
  }
  settleTrees(grid, rng);
  return found.size;
}

const ORES: Raw[] = ['clay', 'coal', 'copper', 'iron'];

const standingAt = (grid: Grid, kind: string): boolean => builtWork(storeOf(grid), kind);

/** How much cut timber someone shoulders at once. */
const ARMFUL = 6;

/** Takes up timber already felled: enough for the house still being raised, or else one armful. */
export function takeLogs(grid: Grid, b: BodyState): boolean {
  const store = storeOf(grid);
  const want = Math.max(ARMFUL, HOUSE_COST - (b.built ?? 0));
  const take = Math.min(store.logs ?? 0, want - (b.wood ?? 0) - (b.stone ?? 0));
  // timber is picked up by hand, at the pile
  if (take <= 0 || Math.abs(b.pts[2].x - (store.logAt ?? -99)) > 8) return false;
  b.wood = (b.wood ?? 0) + take;
  store.logs! -= take;
  return true;
}

/**
 * Stone lying about, as in a heap: open air within a few steps on both sides of it. The ground,
 * pool linings and dressed house walls are left alone.
 */
const isStone = (grid: Grid, i: number): boolean => {
  if (grid.type[i] !== MAT.STONE || grid.seed[i] >= PART_MIN) return false;
  // a mine seam is left for the miners, not carted off for house walls
  if (isQuarry(grid, i)) return false;
  const x = i % grid.width;
  for (const s of [-1, 1]) {
    let open = false;
    for (let r = 1; r <= HEAP_REACH && !open; r++) {
      if (x + s * r < 0 || x + s * r >= grid.width) break;
      const id = grid.type[i + s * r];
      open = id === MAT.EMPTY || MAT_STATE[id] === STATE_GAS || isPassablePlant(id);
    }
    if (!open) return false;
  }
  return true;
};
const HEAP_REACH = 48;
const isDrink = (grid: Grid, i: number): boolean => grid.type[i] === MAT.WATER && grid.data[i] < 10;

/** A stone seam in a mine: rock with coal or ore bedded in the same row, not just any wall. */
const isQuarry = (grid: Grid, i: number): boolean => {
  if (grid.type[i] !== MAT.STONE || grid.seed[i] >= PART_MIN) return false;
  const x = i % grid.width;
  // rock lying on the floor of the village's own gallery is there to be taken
  const mine = storeOf(grid).mine;
  const y = (i / grid.width) | 0;
  if (mine && x >= mine.x0 && x < mine.x1 && y < mine.floor && y >= mine.floor - 4) return true;
  for (let r = 1; r <= 20; r++) {
    for (const nx of [x - r, x + r]) {
      if (nx < 0 || nx >= grid.width) continue;
      const id = grid.type[i - x + nx];
      if (id === MAT.COAL || id === MAT.COPPER_ORE) return true;
    }
  }
  return false;
};

/** What a learner can carry off as stone. */
const isRock = (grid: Grid, i: number): boolean => isStone(grid, i) || isQuarry(grid, i);

const isEarth = (grid: Grid, i: number): boolean => grid.type[i] === MAT.SOIL || grid.type[i] === MAT.WET_SOIL;

/** Whoever's half-built house stands on this left post. */
const ownerOf = (people: Entity[], home: number): BodyState | undefined =>
  people.find((e) => e.body?.alive && e.body.home === home && !!e.body.built && e.body.built < HOUSE_COST)?.body;

/** First cell of column x, within reach of someone whose pelvis is at y, that satisfies `want`. */
/** Only what can be got at from where people walk. */
const open = (want: (g: Grid, i: number) => boolean) => (g: Grid, i: number): boolean => want(g, i) && !buried(g, i);

function inColumn(grid: Grid, x: number, y: number, want: (g: Grid, i: number) => boolean): number {
  if (x < 0 || x >= grid.width) return -1;
  const top = Math.max(0, y - 7);
  // a drawn pool sinks as it is drunk, so the arm (and the pail on its rope) goes further there
  const bottom = Math.min(grid.height - 1, y + (isSettled(storeOf(grid)) ? 18 : 9));
  for (let cy = top; cy <= bottom; cy++) {
    const i = cy * grid.width + x;
    if (want(grid, i)) return i;
    // nothing is reached through solid ground or walls
    const id = grid.type[i];
    const st = MAT_STATE[id];
    // a pail goes down between the planks of a footbridge on drawn land
    if (cy > y && (st === STATE_SOLID || st === STATE_POWDER) && !isPassablePlant(id) && !(grid.seed[i] === PART.PLANK && isSettled(storeOf(grid)))) return -1;
  }
  return -1;
}

export function seek(grid: Grid, x: number, y: number, skip: number | undefined, want: (g: Grid, i: number) => boolean, reach = SIGHT,
  // look past walls that could be cut through
  through = false): number {
  const shut = [false, false];
  // drawn land rolls: the eye follows the ground there, or a gentle rise reads as a wall
  const rolls = isSettled(storeOf(grid));
  const level = [y, y];
  for (let r = 0; r <= reach; r++) {
    for (let s = -1; s <= 1; s += 2) {
      const side = s < 0 ? 0 : 1;
      if (shut[side]) continue;
      const cx = x + r * s;
      if (rolls && r > 1) {
        const at = tread(grid, cx, level[side]);
        if (at === undefined) {
          if (!(skip !== undefined && Math.abs(cx - skip) < 6) && inColumn(grid, cx, level[side], want) >= 0) return cx;
          shut[side] = true;
          continue;
        }
        level[side] = at;
      }
      if (!(skip !== undefined && Math.abs(cx - skip) < 6) && inColumn(grid, cx, level[side], want) >= 0) return cx;
      // nothing beyond a wall can be got at
      if (!rolls && r > 1 && isWall(grid, cx, y) && !(through && canCut(grid, cx, y - 1))) shut[side] = true;
    }
  }
  return -1;
}

/** Something in the way at body height, too tall to step onto. */
function isWall(grid: Grid, x: number, y: number): boolean {
  if (x < 0 || x >= grid.width || y < 1) return true;
  const i = (y - 1) * grid.width + x;
  const id = grid.type[i];
  const st = MAT_STATE[id];
  return (st === STATE_SOLID || st === STATE_POWDER) && !isPassablePlant(id) && !isDoorway(grid, i);
}

export function canWalk(grid: Grid, from: number, to: number, y: number): boolean {
  const step = to > from ? 1 : -1;
  if (Math.abs(to - from) <= 2) return true;
  const cut = incline(grid);
  if (cut && (from >= cut.x - 2 || to >= cut.x - 2)) return canTread(grid, from, to, y);
  // galleries and drawn ground rise and fall
  if (isSettled(storeOf(grid))) return canTread(grid, from, to, y);
  for (let x = from + step * 2; (to - x) * step > 0; x += step) if (isWall(grid, x, y)) return false;
  return true;
}

/** The level a walker comes to on stepping into column x from `level`, or nothing if it is too high. */
function tread(grid: Grid, x: number, level: number): number | undefined {
  let up = 0;
  while (up <= 3 && isWall(grid, x, level - up)) up++;
  if (up > 3) return undefined;
  level -= up;
  // down to whatever there is to stand on
  for (let down = 0; down < 3 && level < grid.height - 1 && !isWall(grid, x, level + 1); down++) level++;
  return level;
}

/** The same, over ground that rises and falls a few rows at a time, as the mine incline does. */
function canTread(grid: Grid, from: number, to: number, y: number): boolean {
  const step = to > from ? 1 : -1;
  let level = y;
  for (let x = from + step; (to - x) * step > 0; x += step) {
    const at = tread(grid, x, level);
    if (at === undefined) return false;
    level = at;
  }
  return true;
}

/** Top ground cell of column x near height y, or -1. */
export function floorOf(grid: Grid, x: number, y: number): number {
  if (x < 0 || x >= grid.width) return -1;
  for (let cy = Math.max(1, y); cy <= Math.min(grid.height - 1, y + 10); cy++) {
    const id = grid.type[cy * grid.width + x];
    const st = MAT_STATE[id];
    if ((st === STATE_SOLID || st === STATE_POWDER) && !isPassablePlant(id) && !isDoorway(grid, cy * grid.width + x)) return cy;
  }
  return -1;
}

/** Level, clear ground for a house whose left post stands at x. Returns the floor row or -1. */
export function buildingPlot(grid: Grid, x: number, y: number, wide = WIDE, tall = HOUSE_COST, yard = EAVE + 4, clears = false): number {
  const floor = floorOf(grid, x, y);
  if (floor < tall + 2 || reserved(grid, x, x + wide)) return -1;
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

function garden(grid: Grid, home: number, x0: number, y: number, skip: number | undefined): number {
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
const claimed = (people: Entity[], wx: number): boolean =>
  people.some(
    (e) =>
      (e.body?.home !== undefined && wx + 8 > e.body.home && wx < e.body.home + 21) ||
      (e.body?.hallX !== undefined && wx + 8 > e.body.hallX - 3 && wx < e.body.hallX + 14)
  );

/** Whether a well already fills within reach of this house. */
function wellNear(grid: Grid, home: number, floor: number): boolean {
  for (let x = Math.max(0, home - 30); x <= Math.min(grid.width - 1, home + 55); x++) {
    const i = floor * grid.width + x;
    if (grid.type[i] === MAT.STONE && grid.data[i] === WELL_SPRING) return true;
  }
  return false;
}

/** A clear, level spot near home for a well. */
function beside(grid: Grid, b: BodyState, x: number, y: number, people: Entity[]): boolean {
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
function brush(grid: Grid, home: number, floor: number, skip: number | undefined): number {
  for (let dx = -7; dx <= HOUSE_SPAN + 2; dx++) {
    const x = home + dx;
    if (x < 0 || x >= grid.width || (dx >= 0 && dx < HOUSE_SPAN) || (skip !== undefined && Math.abs(x - skip) < 6)) continue;
    for (let h = 1; h <= 4; h++) if (floor - h >= 0 && isTinder(grid.type[(floor - h) * grid.width + x])) return x;
  }
  return -1;
}
const HOUSE_SPAN = 17;
const isTinder = (id: number): boolean => id === MAT.GRASS || id === MAT.BAMBOO || id === MAT.TREE || id === MAT.VINE || id === MAT.MOSS;

function give(b: BodyState): void {
  // a plot that cannot be reached is forgotten
  if (b.goal === 'build' && !b.built) b.home = undefined;
  b.avoid = b.to;
  b.avoidT = 900;
  b.goal = undefined;
  b.to = undefined;
}

/** Water used up: by one mouthful, and by watering one spot of the garden. */
const DRINK_CELLS = 2;
const WATERING_CELLS = 3;
const BUCKET_CELLS = 8;
/** Farther than this, digging is quicker than the trip to water. */
const WATER_RUN = 60;

/** A spot well away from trouble, on the side they are already on. */
function fleeFrom(grid: Grid, from: number, x: number): number {
  const side = x >= from ? 1 : -1;
  // already far enough: stay put
  if (Math.abs(x - from) >= 55) return x;
  return Math.max(4, Math.min(grid.width - 5, from + side * 55));
}

/** Water thrown on a fire: flames within a few cells turn to steam and the spot cools. */
function throwWater(grid: Grid, x: number, y: number, rng: XorShift32, R: number, wet: boolean): void {
  for (let dy = -R; dy <= R; dy++) {
    for (let dx = -R; dx <= R; dx++) {
      if (dx * dx + dy * dy > R * R || !grid.inBounds(x + dx, y + dy)) continue;
      const i = (y + dy) * grid.width + x + dx;
      const id = grid.type[i];
      if (id === MAT.FIRE || id === MAT.BLUE_FIRE) {
        grid.setCell(x + dx, y + dy, wet && rng.chance(0.4) ? MAT.STEAM : MAT.EMPTY, rng);
        grid.wakeCell(x + dx, y + dy);
      } else if ((id === MAT.WOOD || id === MAT.TREE) && grid.data[i] > 0) {
        // the timber itself is put out, or it would only throw up new flames
        grid.data[i] = 0;
        grid.heat[i] = grid.ambientHeatQ;
        grid.wakeCell(x + dx, y + dy);
      } else if (heatQToCelsius(grid.heat[i]) > 60 && id !== MAT.LAVA) {
        grid.heat[i] = grid.ambientHeatQ;
        grid.wakeCell(x + dx, y + dy);
      }
    }
  }
}

/** Take water off the top of the pool around column x, so its level really drops. */
export function drawWater(grid: Grid, x: number, y: number, cells: number): number {
  let taken = 0;
  while (taken < cells) {
    let best = -1;
    for (let r = 0; r <= 10; r++) {
      for (const s of r ? [-1, 1] : [1]) {
        const i = inColumn(grid, x + r * s, y, isDrink);
        if (i >= 0 && (best < 0 || i / grid.width < ((best / grid.width) | 0))) best = i;
      }
    }
    if (best < 0) break;
    const bx = best % grid.width;
    const by = (best / grid.width) | 0;
    grid.eraseCell(bx, by);
    grid.wakeCell(bx, by);
    taken++;
  }
  return taken;
}
const isDoor = (o: BodyState | undefined, x: number | undefined): boolean =>
  o?.home !== undefined && (o.built ?? 0) >= HOUSE_COST && x === o.home + DOOR_X;

/** The nearest finished house of anyone, or -1. */
function neighbourDoor(people: Entity[], x: number): number {
  let best = -1;
  for (const e of people) {
    const o = e.body;
    if (o?.home === undefined || (o.built ?? 0) < HOUSE_COST) continue;
    if (best < 0 || Math.abs(o.home + DOOR_X - x) < Math.abs(best - x)) best = o.home + DOOR_X;
  }
  return best;
}


/** Choose what to do next, by what matters most. */
function decide(grid: Grid, ent: Entity, b: BodyState, x: number, y: number, people: Entity[]): void {
  const skip = b.avoid;
  const pick = (goal: Goal, to: number): boolean => {
    if (to < 0) return false;
    if (b.goal !== goal || b.to === undefined || Math.abs(b.to - to) > 8) {
      b.best = undefined;
      b.stuck = 0;
    }
    b.goal = goal;
    b.to = to;
    return true;
  };
  // fruit off a tree, or else fish from a pond
  const gather = (): boolean => {
    if (pick('forage', fruitTree(grid, x, (to) => canWalk(grid, x, to, y)))) return true;
    const water = seek(grid, x, y, skip, isDrink);
    return water >= 0 && fishable(grid, water) && pick('fish', water);
  };
  const built = (b.built ?? 0) >= HOUSE_COST;
  const thirst = b.thirst ?? 0;
  const hunger = b.hunger ?? 0;
  const door = built && b.home !== undefined ? b.home + DOOR_X : -1;
  // out in the winter: stay in until properly warm, under a neighbour's roof if they have none
  const freezing = (b.cold ?? 0) > 70 || (b.goal === 'sleep' && (b.cold ?? 0) > 15);
  const roof = door >= 0 || !freezing ? door : neighbourDoor(people, x);

  if (b.size !== undefined) {
    if (freezing && roof >= 0 && b.alarm === undefined && thirst < 75 && hunger < 75 && pick('sleep', roof)) return;
    // a child: indoors in an emergency or the cold, otherwise close to a parent
    if ((b.alarm !== undefined || b.chilled || b.night || (b.tired ?? 0) > 70) && door >= 0 && !(b.alarm !== undefined && b.home !== undefined && Math.abs(b.alarm - b.home - 8) < 20)) {
      pick(b.alarm !== undefined || b.chilled ? 'shelter' : 'sleep', door);
      return;
    }
    if (b.alarm !== undefined && pick('flee', fleeFrom(grid, b.alarm, x))) return;
    if (thirst > 55 && pick('drink', seek(grid, x, y, skip, isDrink))) return;
    if (hunger > 65 && (pick('eat', seek(grid, x, y, skip, isFood)) || gather())) return;
    const parent = people.find((e) => e.id === b.parent)?.body;
    if (parent && parent.alive) {
      pick('follow', Math.round(parent.ax ?? parent.pts[2].x) + (ent.id % 2 ? 4 : -4));
      return;
    }
    if (door >= 0 && pick('sleep', door)) return;
    b.goal = undefined;
    b.to = undefined;
    return;
  }

  if (b.alarm !== undefined) {
    const threatened = built && b.home !== undefined && Math.abs(b.alarm - b.home - 8) < 20;
    const child = people.find((e) => e.body?.parent === ent.id && e.body.size !== undefined && e.body.alive)?.body;
    // a mother sees her child to safety first
    if (child && !child.indoors && ent.id % 2 === 0) {
      const cx = Math.round(child.ax ?? child.pts[2].x);
      if (Math.abs(cx - x) > 6 && pick('follow', cx)) return;
      if (door >= 0 && !threatened && pick('shelter', door)) return;
      if (pick('flee', fleeFrom(grid, b.alarm, x))) return;
    }
    if (b.alarmFire) {
      // fight it: fill up at the pool, then throw the water on the flames
      if ((b.bucket ?? 0) > 0) {
        if (pick('douse', b.alarm)) return;
      } else {
        // only water that can be reached without passing through the flames
        const fire = b.alarm;
        const side = x >= fire ? 1 : -1;
        const water = seek(grid, x, y, skip, (g, i) => isDrink(g, i) && ((i % g.width) - fire) * side > 0);
        if (water >= 0 && Math.abs(water - x) <= WATER_RUN && pick('drink', water)) return;
        // otherwise smother it with earth dug a few steps back from it
        if (pick('dig', Math.max(2, Math.min(grid.width - 3, fire + side * 9)))) return;
      }
    }
    if (door >= 0 && !threatened && pick('shelter', door)) return;
    if (pick('flee', fleeFrom(grid, b.alarm, x))) return;
  }
  // someone parched who has set off for water keeps to it: choosing afresh on every rise of the
  // ground had them turning to and fro between two pools until they died
  if (b.goal === 'drink' && b.to !== undefined && (b.thirst ?? 0) > 60 && b.alarm === undefined && !b.chilled && Math.abs(b.to - x) > 4 && b.to !== skip) {
    for (let cy = Math.max(0, y - 7); cy < Math.min(grid.height, y + 20); cy++) if (isDrink(grid, cy * grid.width + b.to)) return;
  }
  // the order that keeps someone alive: warmth first, then water, food and only then rest
  if (b.chilled && door >= 0 && pick('shelter', door)) return;
  const store = storeOf(grid);
  // nobody goes hungry at the bottom of the mine: up and out first
  if ((thirst > 45 || hunger > 55 || b.night) && !b.haul && inMine(grid, x, y)) {
    const out = incline(grid)!.x - 6;
    if (canWalk(grid, x, out, y) && pick('climb', out)) return;
  }
  // out of a gallery first
  const gallery = isSettled(store) ? inBore(store, x, y) : undefined;
  if (gallery && (thirst > 45 || hunger > 55 || b.night) && !b.haul && pick('climb', gallery.x - gallery.dir * 6)) return;
  // a new age: whoever is not in want comes to the square to cheer
  const square = store.x >= 0 ? store.x : door;
  if (store.feast && square >= 0 && !b.night && b.alarm === undefined && thirst <= 60 && hunger <= 60 && canWalk(grid, x, square, y) && pick('feast', square + ((ent.id * 5) % 23) - 11)) return;
  if (b.goal === 'feast') b.goal = undefined;
  // the handcart is put away once there is a train to carry the loads
  b.cart = b.size === undefined && has(store, 'wheel') && !has(store, 'railway');
  // ore off the face is put down at the mine mouth, and the digger goes back to digging
  if (b.haul && b.mined && pick('drop', mineHead(grid))) return;
  // with no house yet, a basket is set down as the village's first stock where they stand
  const stores = store.x >= 0 ? store.x : door >= 0 ? door : isSettled(store) ? x : -1;
  if (b.haul && isSettled(store) && thirst < 70 && hunger < 70 && stores >= 0 && pick('haul', stores)) return;
  if (b.cargo && stores >= 0 && thirst < 70 && hunger < 70 && pick('haul', stores)) return;
  // the porter: one at a time takes the heap at the mine down to the store
  if (b.size === undefined && !b.haul && !b.cargo && !has(store, 'railway') && stores >= 0 && thirst <= 45 && hunger <= 45 && !b.night && (piled(grid) >= porterLoad(!!b.cart) || (piled(grid) > 0 && !people.some((e) => e.body?.goal === 'tunnel'))) && !people.some((e) => e.id !== ent.id && (e.body?.goal === 'cart' || e.body?.cargo))) {
    if (canWalk(grid, x, mineHead(grid), y) && pick('cart', mineHead(grid))) return;
  }
  // what the chief has asked for: three hands at most, and none who cannot walk there
  if (store.orders?.length && thirst < 90 && hunger < 90 && people.filter((e) => e.id !== ent.id && e.body?.goal === 'order').length < 3) {
    const order = store.orders.find((o) => (o.act === 'goto' && o.person !== undefined ? o.person === ent.id : o.person !== ent.id) && canWalk(grid, x, o.x, y));
    if (order && pick('order', order.x)) return;
  }
  // a hole that has swallowed a house cuts the village in two: a few of them drop what they are
  // doing, carry off the wreckage and fill it, before anyone goes thirsty on the wrong side
  if (!b.night && thirst < 90 && hunger < 90 && people.filter((e) => e.id !== ent.id && e.body?.goal === 'mend').length < 3) {
    const job = mendJob(grid, homesOf(people), x);
    if (job && canWalk(grid, x, job.stand, y) && pick('mend', job.stand)) return;
  }
  // what can be got at without crossing a gap that lies ahead
  let reachable = (want: (g: Grid, i: number) => boolean) => want;
  // a gap is only worth planks when there is something to cross it for
  if (b.gap) {
    const column = nextPlank(grid, b, x);
    if (column < 0) b.gap = undefined;
    else {
      const dir = column >= x ? 1 : -1;
      const edge = column - dir;
      const thisSide = (want: (g: Grid, i: number) => boolean) => (g: Grid, i: number) => want(g, i) && ((i % g.width) - edge) * dir < 0;
      reachable = thisSide;
      // a crossing is built only for something that is wanted and can be had nowhere but over there
      const far = column + dir * (Math.abs(b.gap.to - column) + 1);
      const overThere = (want: (g: Grid, i: number) => boolean) =>
        seek(grid, x, y, skip, thisSide(want)) < 0 && seek(grid, x, y, skip, (g, i) => want(g, i) && ((i % g.width) - far) * dir >= 0) >= 0;
      // and one that is begun gets finished: half a bridge is a trap
      const left = Math.min(b.gap.from, b.gap.to);
      let begun = false;
      for (let k = 0; k <= Math.abs(b.gap.to - b.gap.from); k++) begun ||= grid.seed[b.gap.y * grid.width + left + k] === PART.PLANK;
      const needed =
        begun ||
        (thirst > 45 && overThere(isDrink)) ||
        (hunger > 45 && store.food <= 0 && overThere(isFood)) ||
        (!built && (b.wood ?? 0) + store.wood + (store.logs ?? 0) > 0 && overThere(isTimber));
      if (needed) {
      if ((b.wood ?? 0) <= 0) takeLogs(grid, b);
      if ((b.wood ?? 0) > 0) {
        if (pick('bridge', column - dir * 3)) return;
      } else if (store.x >= 0 && store.wood > 0 && (store.x - (column - dir)) * dir <= 0) {
        if (pick('store', store.x)) return;
      } else {
        // timber from this side of the gap: the far side is what they cannot reach yet
        const pile = store.logAt;
        if ((store.logs ?? 0) > 0 && pile !== undefined && (pile - (column - dir)) * dir <= 0 && pick('wood', pile)) return;
        if (pick('wood', seek(grid, x, y, skip, thisSide(isTimber)))) return;
      }
      }
    }
  }

  if (thirst > 75 && pick('drink', seek(grid, x, y, skip, reachable(isDrink)))) return;
  // nothing within reach: what about the other side of that wall?
  if (thirst > 75 && pick('drink', seek(grid, x, y, skip, reachable(isDrink), SIGHT, true))) return;
  if (hunger > 85 && seek(grid, x, y, skip, reachable(isFood)) < 0 && pick('eat', seek(grid, x, y, skip, reachable(isFood), SIGHT, true))) return;
  if (hunger > 85 && (pick('eat', seek(grid, x, y, skip, reachable(isFood))) || gather())) return;
  // the healer goes to whoever is worst off
  if (b.healer && thirst < 75 && hunger < 75) {
    const patient = patientOf(people, ent);
    if (patient && pick('heal', Math.round(patient.body!.pts[2].x))) return;
  }
  // the village hearth: warm up at it, and feed it when it has gone out
  const hearth = store.hearth;
  if (hearth && b.winter && thirst < 75 && hunger < 75) {
    if (hearth.lit <= 0 && (b.wood ?? 0) > 0 && pick('warm', hearth.x - 4)) return;
    if (hearth.lit > 0 && (b.cold ?? 0) > 40 && door < 0 && pick('warm', hearth.x + (ent.id % 2 ? 5 : -5))) return;
  }
  // chilled through: indoors until warm again
  if (freezing && roof >= 0 && thirst < 75 && hunger < 75 && pick('sleep', roof)) return;
  // the badly hurt rest at home until they mend
  if (b.health < 65 && door >= 0 && thirst < 60 && hunger < 60 && pick('sleep', door)) return;
  // at night the housed go home to bed
  if (b.night && door >= 0 && thirst < 75 && hunger < 75 && pick('sleep', door)) return;
  if ((b.tired ?? 0) > 70) {
    // if the way home is shut, sleep where they are
    const bed = door >= 0 ? door : x;
    if (pick('sleep', skip !== undefined && Math.abs(bed - skip) < 6 ? x : bed)) return;
  }
  if (thirst > 45 && thirst >= hunger && pick('drink', seek(grid, x, y, skip, reachable(isDrink)))) return;
  // bread that is already baked comes before picking wild greens
  if (hunger > 45 && store.food > 0) {
    if (store.x >= 0) {
      if (pick('store', store.x)) return;
    } else if (millDone(store) && pick('bread', store.mill!.x + 5)) return;
  }
  if (hunger > 45 && (pick('eat', seek(grid, x, y, skip, reachable(isFood))) || gather())) return;
  if (thirst > 45 && pick('drink', seek(grid, x, y, skip, reachable(isDrink)))) return;
  // no pavilion store yet: the bread is at the mill
  const town = storeOf(grid);
  if (hunger > 45 && town.food > 0 && millDone(town) && pick('bread', town.mill!.x + 5)) return;
  // timber already felled is picked up before anyone thinks of felling more
  // a damaged home is mended before anything that can wait
  const stock = (b.wood ?? 0) + (b.stone ?? 0);
  const fetch = (): boolean => {
    // felled timber is used up before another tree comes down
    if (takeLogs(grid, b)) {
      b.goal = undefined;
      return true;
    }
    if ((store.logs ?? 0) > 0 && store.logAt !== undefined && canWalk(grid, x, store.logAt, y)) return pick('wood', store.logAt);
    if (pick('wood', seek(grid, x, y, skip, isStone)) || pick('wood', seek(grid, x, y, skip, isTimber))) return true;
    // nothing left to cut: draw on what has been laid by
    return store.x >= 0 && store.wood + store.stone > 0 && pick('store', store.x);
  };
  if (built && b.home !== undefined && b.homeY !== undefined) {
    if (brokenRow(grid, b.home, b.homeY, HOUSE_COST, houseRow) >= 0) {
      if (stock > 0) {
        b.fix = undefined;
        if (pick('repair', b.home + 9)) return;
      } else if (fetch()) return;
    } else if (timberWallRow(grid, b.home, b.homeY) >= 0) {
      // stone has turned up: wooden walls are rebuilt in it, which fire cannot touch
      if ((b.stone ?? 0) > 0) {
        b.fix = undefined;
        if (pick('repair', b.home + 9)) return;
      } else if (thirst <= 45 && hunger <= 45 && pick('wood', seek(grid, x, y, skip, isStone))) return;
    }
  }
  if (store.x >= 0) {
    // hungry with nothing growing within reach: eat from the store
    if (hunger > 45 && store.food > 0 && pick('store', store.x)) return;
    // building material already laid by saves a trip
    const short = built ? stock === 0 && b.home !== undefined && b.homeY !== undefined && brokenRow(grid, b.home, b.homeY, HOUSE_COST, houseRow) >= 0 : stock < HOUSE_COST - (b.built ?? 0);
    if (short && store.wood + store.stone > 0 && pick('store', store.x)) return;
  }
  // a tool in the hand saves far more work than it costs to make
  if (thirst <= 45 && hunger <= 45) {
    const heap = seek(grid, x, y, skip, isStone);
    const next = nextTool(b, ((b.knows ?? 0) & TOOLS) !== 0, built, (b.stone ?? 0) > 0 || heap >= 0);
    if (next) {
      const cost = next.level === 1 ? COST.wooden : COST.stone;
      if ((b.wood ?? 0) >= cost.wood && (b.stone ?? 0) >= cost.stone) {
        b.making = next.tool;
        // at the doorstep for those who have one, otherwise where they stand
        const bench = b.goal === 'craft' && b.to !== undefined ? b.to : built && b.home !== undefined ? b.home + 9 : x;
        if (pick('craft', bench)) return;
      } else if ((b.stone ?? 0) < cost.stone) {
        if (pick('wood', heap)) return;
      } else if (fetch()) return;
    }
  }
  // public buildings going up or damaged, and other people's half-built houses, need hands.
  // Builders spread themselves over the sites and then double up, the fewest-manned first
  const sites = store.works?.filter(wantsWork) ?? [];
  const builders = people.filter((e) => e.body?.alive && e.body.size === undefined && e.body!.job === 'builder').sort((a, c) => a.id - c.id);
  // with more than one builder, the second sees to the street while the rest put up buildings
  const paver = builders.length > 1 && builders[1].id === ent.id && !!store.road && has(store, 'paving') && (store.road.laid ?? 0) <= store.road.x1 - store.road.x0;
  const houseFirst = builders.length < 2 && sites[0]?.done === 0 && b.job === 'builder' && built && stock > 0 && !!houseJob(grid, people);
  if (!houseFirst && !paver && thirst <= 45 && hunger <= 45 && !b.night && b.size === undefined && (b.job === 'builder' || builders.length === 0)) {
    const manned = (cx: number) => people.filter((e) => e.id !== ent.id && (e.body?.goal === 'raise' || e.body?.goal === 'assist') && Math.abs((e.body.to ?? -99) - cx) <= 7).length;
    const targets: Array<{ x: number; goal: 'raise' | 'assist'; fix?: [number, number] }> = sites.map((w) => ({ x: w.x + 3 + (ent.id % 5), goal: 'raise' as const }));
    if (b.job === 'builder' && built) {
      for (const e of people) {
        const o = e.body;
        if (e.id === ent.id || !o?.alive || o.home === undefined || o.homeY === undefined || !o.built || o.built >= HOUSE_COST) continue;
        targets.push({ x: o.home + 9, goal: 'assist', fix: [o.home, o.homeY] });
      }
    }
    // on a tie a family still without a roof comes before a public building
    const t = targets.filter((c) => canWalk(grid, x, c.x, y)).sort((a, c) => manned(a.x) - manned(c.x) || (a.goal === 'assist' ? 0 : 1) - (c.goal === 'assist' ? 0 : 1))[0];
    if (t) {
      if (t.goal === 'assist') {
        const o = ownerOf(people, t.fix![0])!;
        if ((b[material(o, o.built ?? 0)] ?? 0) > 0) {
          b.fix = t.fix;
          if (pick('assist', t.x)) return;
        } else if (fetch()) return;
      } else if (pick('raise', t.x)) return;
    }
  }
  // the builder looks after every house: holes are closed first, then old ones brought up to date,
  // whenever no public building is waiting on them
  if (b.job === 'builder' && b.size === undefined && built && thirst <= 45 && hunger <= 45 && !b.night) {
    const job = houseJob(grid, people);
    if (job && canWalk(grid, x, job.x + 9, y)) {
      if (stock > 0) {
        b.fix = [job.x, job.floor];
        if (pick(job.what, job.x + 9)) return;
      } else if (fetch()) return;
    }
  }
  // cobbling the street, once the village knows how
  const road = store.road;
  if (road && b.job === 'builder' && has(store, 'paving') && (road.laid ?? 0) <= road.x1 - road.x0 && thirst <= 45 && hunger <= 45 && !b.night) {
    if (pick('pave', road.x0 + (road.laid ?? 0))) return;
  }
  if (isSettled(store) && b.size === undefined && !b.haul && !b.cargo && thirst <= 45 && hunger <= 45 && !b.night) {
    const others = (goal: Goal) => people.filter((e) => e.id !== ent.id && e.body?.goal === goal).length;
    // after ore shut in rock, two at most to the galleries
    // the gatherer at any time; others only once their own roof is up, so houses still get built
    if ((b.job === 'gatherer' || (built && b.job !== 'builder')) && others('bore') < 2) {
      const at = boreFor(grid, store, x, y, oresWanted(store));
      if (at) {
        const stand = boreStand(at.bore, at.k);
        if (canWalk(grid, x, stand, y) && pick('bore', stand)) {
          store.bores ??= [];
          if (!store.bores.includes(at.bore)) store.bores.push(at.bore);
          return;
        }
      }
    }
    // the ground of the village: bumps off, pits filled, puddles gone
    // an unhoused hand levels too: on rolling ground there is nowhere to build until it is done
    if (others('grade') < (built ? 2 : 3)) {
      const plan = grading(grid, store, people, x, y);
      const cx = plan ? gradeColumn(grid, x, plan.ground, plan.keep) : -1;
      if (cx >= 0 && canWalk(grid, x, cx + (cx > x ? -3 : 3), y) && pick('grade', cx)) return;
    }
  }
  // digging: the step wanted next needs ore, and none lies open, so it has to be cut for
  if (b.job === 'gatherer' && !b.haul && b.size === undefined && thirst <= 45 && hunger <= 45 && !b.night && people.filter((e) => e.id !== ent.id && e.body?.goal === 'tunnel').length < 2) {
    const ore = openSteps(store).some((t) => ORES.some((r) => short(store, t, r) > (store.pile?.[r] ?? 0) && seek(grid, x, y, skip, open(isSeam(r)), grid.width) < 0));
    // once there is an engine to feed and a train to fill, the mine is worked on to its end
    const k = ore || has(store, 'steam') ? face(grid) : -1;
    if (k >= 0) {
      // two at most, and the second keeps a pace behind so they are not on top of each other
      const stand = incline(grid)!.x + k - 2 - (people.some((e) => e.id !== ent.id && e.body?.goal === 'tunnel') ? 3 : 0);
      if (canWalk(grid, x, stand, y) && pick('tunnel', stand)) return;
    }
  }
  // learning: fetch what the next step of the tree is short of, a couple of people at a time
  const camp = store.x >= 0 ? store.x : door;
  if (built && camp >= 0 && thirst <= 45 && hunger <= 45 && !b.night && (b.tired ?? 0) <= 60) {
    if (b.haul) {
      if (pick('haul', camp)) return;
    } else if (b.size === undefined && people.filter((e) => e.id !== ent.id && (e.body?.goal === 'mine' || e.body?.goal === 'haul')).length < 2) {
      const at: Partial<Record<Raw, number>> = {};
      const find = (raw: Raw): number => {
        // timber already cut counts as wood to be had
        if (raw === 'wood' && (store.logs ?? 0) >= 2) return store.logAt ?? x;
        if (at[raw] !== undefined) return at[raw];
        const sought = raw === 'wood' ? isTimber : open(raw === 'stone' ? isRock : isSeam(raw));
        // everyone knows where the mine is, however far
        let found = seek(grid, x, y, skip, sought, grid.width);
        // in drawn rock ore is tunnelled for, never picked off the face
        if (isSettled(store) && raw !== 'wood' && raw !== 'stone' && boreFor(grid, store, x, y, new Set([raw]))) return (at[raw] = -1);
        // ore shut inside a drawn hill is tunnelled for from its foot
        if (found < 0 && raw !== 'wood' && isWild(store)) found = foot(grid, x, y, sought, (from, to) => canWalk(grid, from, to, y));
        // no clay seam drawn: it is puddled from earth dug where they stand
        if (found < 0 && raw === 'clay' && isWild(store)) found = seek(grid, x, y, skip, isEarth, grid.width);
        return (at[raw] = found);
      };
      const next = nextTech(store, store.marks?.season ?? '', (raw) => find(raw) >= 0);
      const want = next && RAWS.find((r) => short(store, next, r) > 0);
      if (want) {
        b.seeking = want;
        if (pick('mine', find(want))) return;
      }
    }
  }
  // food comes before a roof: a standing crop is brought in even by the unhoused
  if (!built && town.need === 'food' && thirst <= 45 && farmWork(grid, b, x, y, people, pick, fetch)) return;
  if (!built) {
    const need = HOUSE_COST - (b.built ?? 0);
    if (stock >= need) {
      if (b.home !== undefined) {
        if (pick('build', b.home + 9)) return;
      } else {
        // look for a level plot nearby
        for (let r = 0; r <= 60; r++) {
          for (let s = -1; s <= 1; s += 2) {
            const wx = x + r * s;
            if (buildingPlot(grid, wx, y) >= 0 && canWalk(grid, x, wx + 9, y)) {
              b.home = wx;
              b.homeY = buildingPlot(grid, wx, y);
              if (pick('build', wx + 9)) return;
            }
          }
        }
        // drawn land with no level plot: make one
        if (isWild(store)) {
          const flat = levelPlot(grid, b, x, y, WIDE, EAVE + 4, HOUSE_COST, (wx, _floor, [left, right]) =>
            canWalk(grid, x, wx + 9, y) && !onWork(store, left, right) && !people.some((e) => e.id !== ent.id && e.body?.home !== undefined && Math.abs(e.body.home - wx) < right - left),
            (i, r) => {
              const lengths = fellTree(grid, r, i);
              if (!store.logs) store.logAt = i % grid.width;
              store.logs = (store.logs ?? 0) + lengths * woodLoad(b);
            });
          if (flat) {
            b.home = flat.x;
            b.homeY = flat.floor;
            if (pick('build', flat.x + 9)) return;
          }
        }
      }
    }
    if (stock < need && fetch()) return;
  } else {
    const knows = b.knows ?? 0;
    if (knows & WELL && thirst <= 45 && hunger <= 45) {
      // one well for the village, raised by whoever starts it
      const other = people.some((e) => e.id !== ent.id && e.body?.wellX !== undefined && !e.body.fireWell);
      if (!other && (b.wellRows ?? 0) < WELL_ROWS) {
        if (stock < 2) {
          if (fetch()) return;
        } else {
          if (b.wellX === undefined && beside(grid, b, x, y, people)) b.wellRows = 0;
          if (b.wellX !== undefined && pick('invent', b.wellX + 3)) return;
        }
      }
    }
    // the village well comes first; this one is for the houses
    if (knows & WELL && people.some((e) => !e.body?.fireWell && (e.body?.wellRows ?? 0) >= WELL_ROWS) && thirst <= 45 && hunger <= 45 && b.home !== undefined && b.homeY !== undefined && (b.wellX === undefined || b.fireWell)) {
      const home = b.home;
      // water by the door: one well close to the houses, raised by someone with no well of their own
      const nobodyElse = !people.some((e) => e.body !== b && e.body?.fireWell && e.body.wellX !== undefined);
      // one already begun is finished, though its own spring now counts as water nearby
      const underway = b.fireWell === true && b.wellX !== undefined && (b.wellRows ?? 0) > 0 && (b.wellRows ?? 0) < WELL_ROWS;
      if (underway || (nobodyElse && !wellNear(grid, home, b.homeY))) {
        if (!b.fireWell || b.wellX === undefined || (b.wellRows ?? 0) >= WELL_ROWS) {
          const before = [b.wellX, b.wellY, b.wellRows] as const;
          if (beside(grid, b, home, y, people) && Math.abs(b.wellX! - home) <= 45) {
            b.wellRows = 0;
            b.fireWell = true;
          } else [b.wellX, b.wellY, b.wellRows] = before;
        }
        if (b.fireWell && b.wellX !== undefined && (b.wellRows ?? 0) < WELL_ROWS) {
          if ((b.stone ?? 0) + (b.wood ?? 0) > 0) {
            if (pick('invent', b.wellX + 3)) return;
          } else if (fetch()) return;
        }
      }
    }
    if (knows & FIREBREAK && b.home !== undefined && b.homeY !== undefined && thirst <= 45 && hunger <= 45) {
      if (pick('clear', brush(grid, b.home, b.homeY, skip))) return;
    }
    if (thirst <= 45 && hunger <= 45 && farmWork(grid, b, x, y, people, pick, fetch)) return;
    if (store.x >= 0 && thirst <= 45 && hunger <= 45) {
      // lay things by for harder days
      if ((b.food ?? 0) >= 2 && store.food < foodRoom(store, STORE_LIMIT.food) && pick('store', store.x)) return;
      if (stock >= 4 && store.wood + store.stone < STORE_LIMIT.wood + (builtWork(store, 'market') ? 20 : 0) && pick('store', store.x)) return;
      if (b.job === 'farmer' && store.food < foodRoom(store, STORE_LIMIT.food) && (b.food ?? 0) < 2 && pick('harvest', seek(grid, x, y, skip, isFood))) return;
      if (b.job === 'gatherer' && store.wood < 20 && stock < 4 && fetch()) return;
      // gatherers fill the store from the trees and the pond while there is room
      if (b.job === 'gatherer' && store.food < foodRoom(store, STORE_LIMIT.food) / 2 && (b.food ?? 0) < 2 && gather()) return;
    }
    if (b.home !== undefined && !isPurpose(b.goal) && pick('farm', garden(grid, b.home, x, y, skip))) return;
    // everything needed is there: now for what makes a life
    if (thirst <= 45 && hunger <= 45 && choosePurpose(grid, ent, b, x, y, people, pick)) return;
  }
  b.goal = undefined;
  b.to = undefined;
}

/**
 * One tick of daily life for someone with their feet on the ground.
 * Returns 'walk' (ent.dir points where to go), 'stay' while busy, or 'free' with nothing to do.
 */
export function liveLife(
  ent: Entity, b: BodyState, grid: Grid, rng: XorShift32, a: Axes, people: Entity[] = []
): 'walk' | 'stay' | 'free' {
  const p = b.pts[2];
  const x = Math.round(b.ax ?? p.x);
  const y = Math.round(b.ay ?? p.y);
  b.act = undefined;
  // building and reaching assume ordinary gravity
  if (a.uy > -0.9) return 'free';
  if (b.avoidT && --b.avoidT === 0) b.avoid = undefined;
  // being looked after: stand still until the healer is done
  if (b.treated) {
    b.treated--;
    if (b.alarm === undefined) return 'stay';
  }

  const beat = ent.timer + ent.id * 13;
  const urgent = b.alarm !== undefined && b.goal !== 'douse' && b.goal !== 'dig' && b.goal !== 'flee' && b.goal !== 'shelter';
  const duty = (b.goal === 'bury' || b.goal === 'mourn') && b.alarm === undefined && (b.thirst ?? 0) < 85 && (b.hunger ?? 0) < 90;
  if (!duty && beat % (b.size !== undefined || urgent ? 10 : 30) === 0 && !(b.goal === 'sleep' && (b.tired ?? 0) > 5 && b.alarm === undefined)) decide(grid, ent, b, x, y, people);
  const goal = b.goal as Goal | undefined;
  if (!goal || b.to === undefined) return 'free';

  const dx = b.to - x;
  const reach =
    goal === 'build' || goal === 'assist' || goal === 'repair' || goal === 'renovate' || goal === 'invent' || goal === 'craft' || goal === 'bridge' || goal === 'mill' || goal === 'sleep' || goal === 'shelter' ? 2 : goal === 'douse' ? 16 : goal === 'follow' ? 6 : goal === 'bore' ? 2 : 4;
  // nobody lies down in a pool: keep going until they are out of it
  const wetBed = goal === 'sleep' && b.submerged > 0;
  if (Math.abs(dx) > reach || wetBed) {
    if (wetBed && Math.abs(dx) <= reach) return 'walk';
    ent.dir = dx > 0 ? 1 : -1;
    // the patient waits for the healer, so long as the way to them is open
    if (goal === 'heal') {
      const patient = patientOf(people, ent)?.body;
      if (patient && canWalk(grid, x, Math.round(patient.pts[2].x), y)) patient.treated = 30;
    }
    // held up: see what is in the way and make a way through it
    if ((b.stuck ?? 0) > 40 && goal !== 'flee' && b.size === undefined) {
      const floor = floorOf(grid, x, y);
      const street = b.homeY ?? storeOf(grid).road?.floor ?? -1;
      const block = floor < 0 ? [] : obstacle(grid, x, floor, street, ent.dir);
      if (block.length > 0) {
        b.act = 'work';
        if (beat % SOLVE_BEAT === 0) {
          cutWay(grid, rng, b, block);
          practise(b, 'craft', 0.05);
          b.idea = Math.max(b.idea ?? 0, 120);
          b.best = undefined;
        }
        return 'stay';
      }
    }
    // not getting any closer: something is in the way
    if (b.best === undefined || Math.abs(dx) < b.best - 2) {
      b.best = Math.abs(dx);
      b.stuck = 0;
    } else if ((b.stuck = (b.stuck ?? 0) + 1) > 240) {
      give(b);
      return 'free';
    }
    return 'walk';
  }
  b.stuck = 0;
  // at their own door: inside they go
  const atHome =
    (b.home !== undefined && (b.built ?? 0) >= HOUSE_COST && b.to === b.home + DOOR_X) ||
    ((b.cold ?? 0) > 0 && people.some((e) => isDoor(e.body, b.to)));
  if (goal === 'follow' || goal === 'flee') {
    b.goal = goal === 'flee' && b.alarm !== undefined ? goal : undefined;
    return 'stay';
  }
  if (goal === 'bury') return attendFuneral(grid, ent, b, people);
  if (goal === 'mourn') {
    // standing quietly by the stone
    ent.dir = dx >= 0 ? 1 : -1;
    return 'stay';
  }
  if (goal === 'douse') {
    ent.dir = dx >= 0 ? 1 : -1;
    b.act = 'work';
    // water is slung quickly; earth takes a shovel stroke at a time
    if (beat % (b.earth ? 20 : 10) === 0) {
      if (b.alarm !== undefined && b.alarmY !== undefined) throwWater(grid, b.alarm, b.alarmY, rng, b.earth ? 6 : 10, !b.earth);
      b.bucket = (b.bucket ?? 1) - 1;
      if (b.bucket <= 0) b.goal = undefined;
    }
    return 'stay';
  }
  if (goal === 'dig') {
    b.act = 'work';
    if (beat % 40 === 0) {
      b.bucket = earthLoad(b) + (b.job === 'firefighter' ? 1 : 0);
      b.earth = true;
      b.goal = undefined;
    }
    return 'stay';
  }
  if (isPurpose(goal)) {
    ent.dir = dx >= 0 ? 1 : -1;
    return doPurpose(grid, ent, b, people, rng);
  }
  if (goal !== 'sleep') ent.dir = dx >= 0 ? 1 : -1;
  if (goal === 'shelter') {
    b.indoors = atHome;
    if (!b.chilled && b.alarm === undefined) b.goal = undefined;
    return 'stay';
  }
  if (goal === 'feast') {
    if (!storeOf(grid).feast) b.goal = undefined;
    else b.act = 'cheer';
    return 'stay';
  }
  b.act = goal === 'sleep' ? 'sleep' : 'work';

  if (goal === 'sleep') {
    b.indoors = atHome;
    b.tired = Math.max(0, (b.tired ?? 0) - 0.07);
    if (b.indoors) b.health = Math.min(100, b.health + 0.03);
    if (b.tired <= 1 && !b.night && !((b.cold ?? 0) > 15) && (b.health >= 80 || (b.thirst ?? 0) > 60 || (b.hunger ?? 0) > 60)) b.goal = undefined;
    return 'stay';
  }
  // stone tools make light work of building
  const building = goal === 'build' || goal === 'assist' || goal === 'repair' || goal === 'renovate' || goal === 'invent';
  const base = building ? [34, 24, 16][tier(b, 'axe')] : goal === 'farm' ? [28, 20, 14][tier(b, 'hoe')] : 28;
  const skilled = (building && b.job === 'builder') || (goal === 'farm' && b.job === 'farmer');
  if (beat % workBeat(b, goal === 'farm' ? 'green' : 'craft', Math.round((skilled ? base * 0.7 : base) * (b.metal === 2 ? 0.75 : 1) * (isExpert(b) ? 0.85 : 1))) !== 0) return 'stay';

  if (isFarmGoal(goal)) {
    doFarm(grid, b, rng, () => {
      const source = seek(grid, x, y, undefined, isDrink);
      return source >= 0 && drawWater(grid, source, y, WATERING_CELLS) > 0;
    });
    return 'stay';
  }
  if (goal === 'raise') {
    if (!storeOf(grid).works?.some((w) => wantsWork(w) && onSite(w, b.to))) b.goal = undefined;
    else b.act = 'work';
    return 'stay';
  }
  if (goal === 'order') {
    const store = storeOf(grid);
    const order = store.orders?.find((o) => Math.abs(o.x - (b.to ?? -99)) <= 1);
    if (!order) {
      b.goal = undefined;
      return 'stay';
    }
    if (order.act !== 'goto') b.act = 'work';
    if (orderStroke(grid, rng, order, people)) {
      store.orders = store.orders!.filter((o) => o !== order);
      b.goal = undefined;
    }
    return 'stay';
  }
  if (goal === 'mend') {
    const job = mendJob(grid, homesOf(people), Math.round(ent.x));
    if (!job || Math.abs(job.stand - Math.round(ent.x)) > 6) {
      b.goal = undefined;
      return 'stay';
    }
    b.act = 'work';
    b.mending = job.what;
    mendStroke(grid, rng, job);
    return 'stay';
  }
  if (goal === 'pave') {
    const road = storeOf(grid).road;
    if (!road || (road.laid ?? 0) > road.x1 - road.x0) {
      b.goal = undefined;
      return 'stay';
    }
    b.act = 'work';
    if (beat % workBeat(b, 'craft', 10) === 0) {
      road.laid = (road.laid ?? 0) + 3;
      b.to = road.x0 + road.laid;
      practise(b, 'craft', 0.05);
    }
    return 'stay';
  }
  if (goal === 'drop') {
    const store = storeOf(grid);
    if (b.haul) (store.pile ??= {})[b.haul.kind] = (store.pile[b.haul.kind] ?? 0) + b.haul.n;
    b.haul = undefined;
    b.mined = undefined;
    b.goal = undefined;
    return 'stay';
  }
  if (goal === 'cart') {
    const pile = (storeOf(grid).pile ??= {});
    let room = porterLoad(!!b.cart);
    const load: Partial<Record<string, number>> = {};
    for (const raw of Object.keys(pile)) {
      const n = Math.min(room, pile[raw]!);
      if (n <= 0) continue;
      load[raw] = n;
      pile[raw]! -= n;
      room -= n;
    }
    if (Object.keys(load).length) b.cargo = load;
    b.goal = undefined;
    return 'stay';
  }
  if (goal === 'climb') {
    b.goal = undefined;
    return 'stay';
  }
  if (goal === 'tunnel') {
    const k = face(grid);
    // the face has moved on, or there is nothing left to cut
    if (k < 0 || Math.abs(incline(grid)!.x + k - 2 - x) > 5) {
      b.goal = undefined;
      return 'stay';
    }
    b.act = 'work';
    if (beat % workBeat(b, 'craft', 16) === 0) {
      practise(b, 'craft', 0.1);
      if (strike(grid, rng, b, k)) b.goal = undefined;
    }
    return 'stay';
  }
  if (goal === 'heal') {
    const patient = patientOf(people, ent)?.body;
    if (!patient || Math.abs(patient.pts[2].x - x) > 9 || !tend(grid, patient)) {
      b.goal = undefined;
      return 'stay';
    }
    patient.treated = 30;
    b.act = 'work';
    return 'stay';
  }
  if (goal === 'warm') {
    const h = storeOf(grid).hearth;
    if (h && h.lit <= 0 && (b.wood ?? 0) > 0) {
      b.wood!--;
      h.lit = LOG_BURNS;
      b.goal = undefined;
    } else if (!h || h.lit <= 0 || (b.cold ?? 0) < 8 || (b.thirst ?? 0) > 75 || (b.hunger ?? 0) > 75) b.goal = undefined;
    return 'stay';
  }
  if (goal === 'grade') {
    const store = storeOf(grid);
    const plan = grading(grid, store, people, x, y);
    if (!plan) {
      b.goal = undefined;
      return 'stay';
    }
    b.act = 'work';
    if (beat % workBeat(b, 'craft', 8) === 0 && !gradeStroke(grid, rng, b.to, plan.ground, plan.keep)) b.goal = undefined;
    return 'stay';
  }
  if (goal === 'bore') {
    const store = storeOf(grid);
    const want = oresWanted(store);
    const at = boreFor(grid, store, x, y, want);
    let done = !at || Math.abs(boreStand(at.bore, at.k) - x) > 8;
    if (!done) {
      b.act = 'work';
      if (beat % workBeat(b, 'craft', 12) === 0) {
        practise(b, 'craft', 0.1);
        done = boreStroke(grid, rng, store, at!.bore, b, want);
        if (!done) b.to = boreStand(at!.bore, at!.bore.floors.length);
      }
    }
    if (done || b.night || (b.thirst ?? 0) > 60 || (b.hunger ?? 0) > 65) {
      // the basket is made up: ore for the most part, and the good stone off the face with it
      const load = b.load ?? {};
      const cargo: Partial<Record<string, number>> = {};
      for (const [raw, cells] of Object.entries(load)) {
        const n = raw === 'stone' ? Math.min(10, Math.ceil(cells! / 16)) : Math.ceil(cells! / 4);
        if (n > 0) cargo[raw] = n;
      }
      const main = Object.keys(cargo).filter((r) => r !== 'stone').sort((p, q) => cargo[q]! - cargo[p]!)[0] ?? (cargo.stone ? 'stone' : undefined);
      if (main) {
        b.haul = { kind: main, n: cargo[main]! };
        delete cargo[main];
        b.cargo = Object.keys(cargo).length ? cargo : undefined;
      }
      b.load = undefined;
      b.goal = undefined;
    }
    return 'stay';
  }
  if (goal === 'mine') {
    const raw = (b.seeking ?? 'wood') as Raw;
    const want = raw === 'wood' ? isTimber : open(raw === 'stone' ? isRock : isSeam(raw));
    const pile = storeOf(grid);
    if (raw === 'wood' && (pile.logs ?? 0) >= 2 && Math.abs(x - (pile.logAt ?? -99)) <= 6) {
      // cut timber is shouldered and carried to the camp
      const n = Math.min(pile.logs!, 2 + (b.metal ?? 0) + 3 * known(pile, 'wheel'));
      pile.logs! -= n;
      b.haul = { kind: 'wood', n };
      b.goal = undefined;
      return 'stay';
    }
    let i = -1;
    for (let r = 0; r <= 5 && i < 0; r++) {
      i = inColumn(grid, b.to + r, y, want);
      if (i < 0) i = inColumn(grid, b.to - r, y, want);
    }
    if (i < 0 && raw !== 'wood' && isWild(pile)) i = deposit(grid, b.to, y, want);
    // earth for clay is a basketful off the top: the ground is left whole
    let scoop = false;
    if (i < 0 && raw === 'clay' && isWild(pile)) {
      i = inColumn(grid, b.to, y, isEarth);
      scoop = i >= 0;
    }
    if (i >= 0) {
      const cx = i % grid.width;
      const cy = (i / grid.width) | 0;
      // the whole tree comes down: what does not go in this load is cut and waiting for later
      if (grid.type[i] === MAT.TREE) {
        const lengths = fellTree(grid, rng, i) - 1;
        const store = storeOf(grid);
        if (!store.logs) store.logAt = cx;
        store.logs = (store.logs ?? 0) + lengths * woodLoad(b);
      }
      else if (!scoop) {
        grid.eraseCell(cx, cy);
        grid.wakeCell(cx, cy);
      }
      const seam = raw !== 'wood' && raw !== 'stone';
      b.haul = { kind: raw, n: 2 + (b.metal ?? 0) + 3 * known(storeOf(grid), 'wheel') + (seam ? known(storeOf(grid), 'props') : 0) };
      practise(b, 'craft', 0.3);
    }
    b.goal = undefined;
    return 'stay';
  }
  if (goal === 'haul') {
    const store = storeOf(grid);
    if (b.haul) {
      (store.mats ??= {})[b.haul.kind] = (store.mats[b.haul.kind] ?? 0) + b.haul.n;
      record(store, b.haul.kind as Raw, b.haul.n);
    }
    for (const [raw, n] of Object.entries(b.cargo ?? {})) {
      (store.mats ??= {})[raw] = (store.mats[raw] ?? 0) + n!;
      record(store, raw as Raw, n!);
    }
    b.cargo = undefined;
    b.haul = undefined;
    b.goal = undefined;
    return 'stay';
  }
  if (goal === 'store') {
    const store = storeOf(grid);
    const have = (b.wood ?? 0) + (b.stone ?? 0);
    const need = (b.built ?? 0) >= HOUSE_COST ? (b.gap ? 6 : 0) : HOUSE_COST - (b.built ?? 0);
    const broken = b.home !== undefined && b.homeY !== undefined && (b.built ?? 0) >= HOUSE_COST && brokenRow(grid, b.home, b.homeY, HOUSE_COST, houseRow) >= 0;
    if ((b.hunger ?? 0) > 45 && store.food > 0) {
      store.food--;
      b.hunger = Math.max(0, (b.hunger ?? 0) - 45);
    } else if (have < Math.max(need, broken ? 4 : 0) && store.wood + store.stone > 0) {
      for (const kind of ['wood', 'stone'] as const) {
        const take = Math.min(store[kind], Math.max(need, 4) - (b.wood ?? 0) - (b.stone ?? 0));
        if (take > 0) {
          store[kind] -= take;
          b[kind] = (b[kind] ?? 0) + take;
        }
      }
    } else {
      // keep what a job in hand still needs, leave the rest
      if (need === 0) {
        for (const kind of ['wood', 'stone'] as const) {
          const give = Math.min(b[kind] ?? 0, STORE_LIMIT[kind] + (builtWork(store, 'market') ? 20 : 0) - store[kind]);
          store[kind] += give;
          b[kind] = (b[kind] ?? 0) - give;
        }
      }
      const meals = Math.min(b.food ?? 0, foodRoom(store, STORE_LIMIT.food) - store.food);
      store.food += meals;
      b.food = (b.food ?? 0) - meals;
    }
    b.goal = undefined;
    return 'stay';
  }
  if (goal === 'bridge') {
    const px = Math.round(ent.body!.pts[2].x);
    const column = nextPlank(grid, b, px);
    if (column < 0 || !b.gap || (b.wood ?? 0) <= 0) {
      if (column < 0) b.gap = undefined;
      b.goal = undefined;
      return 'stay';
    }
    // one length of timber spans four cells
    const dir = column >= px ? 1 : -1;
    for (let k = 0; k < 4; k++) {
      const next = nextPlank(grid, b, px);
      if (next >= 0 && Math.abs(next - column) < 4 && (next - column) * dir >= 0) layPlank(grid, next, b.gap.y, rng);
    }
    b.wood = b.wood! - 1;
    practise(b, 'craft', 0.4);
    b.goal = undefined;
    return 'stay';
  }

  if (goal === 'craft') {
    const tool = b.making;
    if (tool) {
      const level = tier(b, tool) + 1;
      const cost = level === 1 ? COST.wooden : COST.stone;
      if (level <= 2 && (b.wood ?? 0) >= cost.wood && (b.stone ?? 0) >= cost.stone) {
        b.wood = (b.wood ?? 0) - cost.wood;
        b.stone = (b.stone ?? 0) - cost.stone;
        b[tool] = level;
        practise(b, 'craft', 0.8);
      }
    }
    b.making = undefined;
    b.goal = undefined;
    return 'stay';
  }
  if (goal === 'invent') {
    const n = b.wellRows ?? 0;
    const kind = (b.stone ?? 0) > 0 ? 'stone' : 'wood';
    if (b.wellX === undefined || b.wellY === undefined || n >= WELL_ROWS || (b[kind] ?? 0) <= 0) {
      b.goal = undefined;
      return 'stay';
    }
    // the ground was taken before the first stone was laid: look again
    if (n === 0 && (claimed(people, b.wellX) || buildingPlot(grid, b.wellX, y, 6, WELL_ROWS, 2, true) < 0)) {
      b.wellX = undefined;
      b.goal = undefined;
      return 'stay';
    }
    wellRow(grid, b.wellX, b.wellY, n, kind === 'stone' ? MAT.STONE : MAT.WOOD, rng);
    // the roof and posts are light work; only the basin and the roof use up material
    if (n < 3 || n === WELL_ROWS - 1) b[kind] = b[kind]! - 1;
    practise(b, 'craft', 0.5);
    b.wellRows = n + 1;
    return 'stay';
  }
  if (goal === 'clear') {
    const floor = b.homeY;
    if (floor !== undefined) {
      for (let cx = b.to - 1; cx <= b.to + 1; cx++) {
        for (let h = 1; h <= 14; h++) {
          if (cx < 0 || cx >= grid.width || floor - h < 0 || !isTinder(grid.type[(floor - h) * grid.width + cx])) continue;
          grid.setCell(cx, floor - h, MAT.EMPTY as MatId, rng);
          grid.wakeCell(cx, floor - h);
        }
      }
    }
    practise(b, 'green', 0.3);
    b.goal = undefined;
    return 'stay';
  }

  if (goal === 'repair') {
    // their own, or the one a builder has been called to
    const [hx, hy] = b.fix ?? [b.home, b.homeY];
    if (hx === undefined || hy === undefined) {
      b.goal = undefined;
      return 'stay';
    }
    const n = brokenRow(grid, hx, hy, HOUSE_COST, houseRow);
    if (n >= 0) {
      const kind = material(b, n);
      if ((b[kind] ?? 0) <= 0 || !raiseRow(grid, hx, hy, n, houseRow, rng, kind === 'stone' ? MAT.STONE : MAT.WOOD)) {
        b.goal = undefined;
        return 'stay';
      }
      b[kind] = b[kind]! - 1;
    } else {
      const m = (b.stone ?? 0) > 0 ? timberWallRow(grid, hx, hy) : -1;
      if (m < 0) {
        b.goal = undefined;
        return 'stay';
      }
      faceRow(grid, hx, hy, m, rng);
      b.stone = b.stone! - 1;
    }
    practise(b, 'craft', 0.5);
    return 'stay';
  }

  if (goal === 'renovate') {
    const store = storeOf(grid);
    const at = b.fix?.[0];
    const kind = (b.stone ?? 0) > 0 ? 'stone' : 'wood';
    if (at === undefined || (b[kind] ?? 0) <= 0 || (store.look?.[at] ?? AGES.length) >= AGES.indexOf(ageOf(store))) {
      b.goal = undefined;
      return 'stay';
    }
    b[kind] = b[kind]! - 1;
    const reno = (store.reno ??= {});
    reno[at] = (reno[at] ?? 0) + 1;
    practise(b, 'craft', 0.5);
    if (reno[at] >= RENOVATION) {
      store.look![at] = AGES.indexOf(ageOf(store));
      delete reno[at];
      b.goal = undefined;
    }
    return 'stay';
  }

  if (goal === 'build') {
    const n = b.built ?? 0;
    const kind = material(b, n);
    if (b.home === undefined || b.homeY === undefined || n >= HOUSE_COST || (b[kind] ?? 0) <= 0) {
      b.goal = undefined;
      return 'stay';
    }
    // someone else started on this ground first: find another plot
    if (n === 0 && buildingPlot(grid, b.home, y) < 0) {
      b.home = undefined;
      b.goal = undefined;
      return 'stay';
    }
    if (!raiseRow(grid, b.home, b.homeY, n, houseRow, rng, kind === 'stone' ? MAT.STONE : MAT.WOOD)) return 'stay';
    b[kind] = b[kind]! - 1;
    practise(b, 'craft', 0.5);
    b.built = n + 1;
    if (b.built >= HOUSE_COST) (storeOf(grid).look ??= {})[b.home] = AGES.indexOf(ageOf(storeOf(grid)));
    return 'stay';
  }

  if (goal === 'assist') {
    const o = b.fix && ownerOf(people, b.fix[0]);
    const n = o?.built ?? 0;
    const kind = o ? material(o, n) : 'wood';
    if (!o || n >= HOUSE_COST || (b[kind] ?? 0) <= 0) {
      b.goal = undefined;
      return 'stay';
    }
    b.act = 'work';
    if (!raiseRow(grid, o.home!, o.homeY!, n, houseRow, rng, kind === 'stone' ? MAT.STONE : MAT.WOOD)) return 'stay';
    b[kind] = b[kind]! - 1;
    practise(b, 'craft', 0.5);
    o.built = n + 1;
    if (o.built >= HOUSE_COST) (storeOf(grid).look ??= {})[o.home!] = AGES.indexOf(ageOf(storeOf(grid)));
    return 'stay';
  }

  if (goal === 'farm') {
    const floor = floorOf(grid, b.to, y);
    if (floor > 1 && grid.type[(floor - 1) * grid.width + b.to] === MAT.EMPTY) {
      const i = floor * grid.width + b.to;
      // watered by hand with water carried from the pool, then sown
      if (grid.type[i] === MAT.SOIL) {
        const source = seek(grid, x, y, undefined, isDrink);
        if (source >= 0 && drawWater(grid, source, y, WATERING_CELLS) > 0) grid.setCell(b.to, floor, MAT.WET_SOIL, rng);
      }
      grid.setCell(b.to, floor - 1, MAT.SEED, rng);
      grid.data[(floor - 1) * grid.width + b.to] = 1;
      grid.wakeCell(b.to, floor - 1);
    }
    b.goal = undefined;
    return 'stay';
  }

  // loose stone first, so long as some is within reach
  let stony = false;
  if (goal === 'wood') for (let r = -5; r <= 5 && !stony; r++) stony = inColumn(grid, b.to + r, y, isStone) >= 0;
  if (goal === 'wood' && Math.abs(x - (storeOf(grid).logAt ?? -99)) <= 5 && takeLogs(grid, b)) {
    b.goal = undefined;
    return 'stay';
  }
  if (goal === 'forage' || goal === 'fish') {
    let got = 0;
    if (goal === 'forage') {
      if (pickFruit(grid, b.to)) got = 2;
      else b.goal = undefined;
    } else if (!fishable(grid, b.to)) b.goal = undefined;
    else if (rng.nextFloat() < 0.35) got = 1;
    b.act = 'work';
    if (got) {
      // eaten on the spot by the hungry; put by otherwise
      if ((b.hunger ?? 0) > 20) b.hunger = Math.max(0, (b.hunger ?? 0) - 22 * got);
      else b.food = (b.food ?? 0) + got;
    }
    if (goal === 'forage' || (got && ((b.hunger ?? 0) <= 20 || (b.food ?? 0) >= 4))) b.goal = undefined;
    return 'stay';
  }
  const want = goal === 'drink' ? isDrink : goal === 'eat' || goal === 'harvest' ? isFood : stony ? isStone : isTimber;
  let i = -1;
  for (let r = 0; r <= 5 && i < 0; r++) {
    i = inColumn(grid, b.to + r, y, want);
    if (i < 0) i = inColumn(grid, b.to - r, y, want);
  }
  if (i < 0) {
    b.goal = undefined;
    return 'stay';
  }
  const cx = i % grid.width;
  const cy = (i / grid.width) | 0;
  // every mouthful is water gone from the pool
  if (goal === 'drink') {
    // in an emergency the trip to the pool is for a bucket, unless they are parched
    if (b.alarmFire && (b.thirst ?? 0) < 75 && b.size === undefined) {
      if (drawWater(grid, cx, y, BUCKET_CELLS) > 0) {
        b.bucket = (b.job === 'firefighter' ? 10 : 8) + (standingAt(grid, 'potter') ? 4 : 0);
        b.earth = false;
      }
      b.goal = undefined;
      return 'stay';
    }
    drawWater(grid, cx, y, DRINK_CELLS);
  }
  let felled = 0;
  if (goal !== 'drink') {
    if (goal === 'wood' && grid.type[i] === MAT.TREE) {
      // someone else's felling may have left plenty by the time they get here
      if (takeLogs(grid, b)) {
        b.goal = undefined;
        return 'stay';
      }
      felled = fellTree(grid, rng, i);
    } else {
      grid.eraseCell(cx, cy);
      grid.wakeCell(cx, cy);
    }
  }
  if (goal === 'drink') {
    b.thirst = Math.max(0, (b.thirst ?? 0) - 20);
    if (b.thirst < 5) b.goal = undefined;
  } else if (goal === 'eat') {
    b.hunger = Math.max(0, (b.hunger ?? 0) - 14);
    if (b.hunger < 5) b.goal = undefined;
  } else if (goal === 'harvest') {
    b.food = (b.food ?? 0) + (b.job === 'farmer' ? 2 : 1);
    if (b.food >= 4) b.goal = undefined;
  } else {
    const kind = stony ? 'stone' : 'wood';
    b.quarry = stony;
    b[kind] = (b[kind] ?? 0) + (stony ? stoneLoad(b) : woodLoad(b)) + (b.job === 'gatherer' ? (isExpert(b) ? 2 : 1) : 0) + ((b.knows ?? 0) & 32 ? 2 : 0) + (b.trait === 'diligent' ? 1 : 0) + (b.metal ?? 0) + known(storeOf(grid), 'stonework', 'bronze', 'steel') + (standingAt(grid, 'smithy') ? 1 : 0) + (standingAt(grid, 'factory') ? 2 : 0);
    // every length of the felled trunk is worth a load, as it was when cut piece by piece
    if (felled > 1) {
      const store = storeOf(grid);
      if (!store.logs) store.logAt = cx;
      store.logs = (store.logs ?? 0) + (felled - 1) * woodLoad(b);
      takeLogs(grid, b);
    }
    // a housed person fetches for others, so takes a proper load
    if ((b.wood ?? 0) + (b.stone ?? 0) >= ((b.built ?? 0) >= HOUSE_COST ? 6 : HOUSE_COST - (b.built ?? 0))) b.goal = undefined;
  }
  return 'stay';
}

/** A childhood lasts about five minutes. */
const GROWTH_PER_TICK = 0.45 / 18000;

/** Needs grow with time. */
export function feelNeeds(ent: Entity, b: BodyState, grid: Grid): void {
  feelWants(ent, b);
  // people do not all get thirsty at the same moment
  const own = 0.8 + ((ent.id * 37) % 40) / 100;
  b.thirst = Math.min(100, (b.thirst ?? 20 + ((ent.id * 29) % 30)) + 0.008 * own);
  b.hunger = Math.min(100, (b.hunger ?? 15 + ((ent.id * 53) % 30)) + 0.006 * own);
  if (b.act !== 'sleep') b.tired = Math.min(100, (b.tired ?? (ent.id * 17) % 25) + 0.0045 * own);
  if (b.size !== undefined) {
    b.size += GROWTH_PER_TICK;
    // grown up: still part of the family household, and now does a share of the work
    if (b.size >= 1) {
      b.size = undefined;
      b.parent = undefined;
    }
  }
  goWithout(b, grid);
}

/** Every house the village knows of, lived in or waiting. */
/** Loads of timber or stone it takes to bring a house up to date. */
export const RENOVATION = 8;

/** The next house wanting a builder: one with a hole in it, or else one behind the times. */
function houseJob(grid: Grid, people: Entity[]): { x: number; floor: number; what: 'repair' | 'renovate' } | undefined {
  const store = storeOf(grid);
  const homes: Array<[number, number]> = [...homesOf(people), ...(store.vacant ?? []).map((v): [number, number] => [v.x, v.floor])];
  for (const [x, floor] of homes) if (brokenRow(grid, x, floor, HOUSE_COST, houseRow) >= 0) return { x, floor, what: 'repair' };
  const now = AGES.indexOf(ageOf(store));
  for (const [x, floor] of homes) if ((store.look?.[x] ?? now) < now) return { x, floor, what: 'renovate' };
  return undefined;
}

/** Which ores are worth driving after: those the store is not yet heaped with. */
function oresWanted(store: Store): Set<Raw> {
  return new Set(ORES.filter((r) => (store.mats?.[r] ?? 0) < 30));
}

/** The ground the village levels on drawn land, and the floors it must meet on the way. */
function grading(grid: Grid, store: Store, people: Entity[], x: number, y: number): { ground: Span; keep: Span[] } | undefined {
  const homes: Array<[number, number]> = people.flatMap((e): Array<[number, number]> => {
    const o = e.body;
    return o?.home !== undefined && o.homeY !== undefined ? [[o.home, o.homeY]] : [];
  });
  if ((store.grade ?? -1) < 0) {
    // the floors already built on, or else the middle height of the ground about them
    const tops = homes.map((h) => h[1]);
    for (let cx = x - 45; !homes.length && cx <= x + 45; cx++) {
      for (let cy = Math.max(0, y - 14); cy < Math.min(grid.height, y + 20); cy++) {
        const id = grid.type[cy * grid.width + cx];
        if (id !== MAT.SOIL && id !== MAT.WET_SOIL && id !== MAT.SAND) continue;
        tops.push(cy);
        break;
      }
    }
    if (tops.length < (homes.length ? 1 : 30)) return undefined;
    store.grade = tops.sort((a, c) => a - c)[tops.length >> 1];
  }
  const xs = [x, ...homes.map((h) => h[0]), ...(store.bores ?? []).map((o) => o.x)];
  const ground: Span = { from: Math.max(0, Math.min(...xs) - 30), to: Math.min(grid.width - 1, Math.max(...xs) + 45), level: store.grade! };
  const keep: Span[] = homes.map(([h, floor]) => ({ from: h - 2, to: h + WIDE + 1, level: floor }));
  for (const [from, to] of (store.ponds ??= ponds(grid))) keep.push({ from, to, level: store.grade! });
  for (const w of store.works ?? []) keep.push({ from: w.x - 1, to: w.x + 18, level: floorOf(grid, w.x, y - 8) });
  for (const g of store.graves ?? []) keep.push({ from: g.x - 2, to: g.x + 2, level: floorOf(grid, g.x, y - 8) });
  if (store.field) keep.push({ from: store.field.x - 1, to: store.field.x + 30, level: floorOf(grid, store.field.x, y - 8) });
  // a gallery mouth opens on the ground as it was found
  for (const o of store.bores ?? []) keep.push({ from: Math.min(o.x, o.x + o.dir * o.floors.length), to: Math.max(o.x, o.x + o.dir * o.floors.length), level: o.base });
  return { ground, keep: keep.filter((k) => k.level >= 0) };
}

function homesOf(people: Entity[]): Array<[number, number]> {
  return people.flatMap((e): Array<[number, number]> => {
    const o = e.body;
    return o?.home !== undefined && o.homeY !== undefined && (o.built ?? 0) >= HOUSE_COST ? [[o.home, o.homeY]] : [];
  });
}
