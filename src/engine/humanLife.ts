import { BodyState, Entity, MAT, type MatId } from '../types/sandbox';
import { Grid } from './grid';
import { XorShift32 } from './rng';
import { PART, PART_MIN } from './plantShape';
import { choosePurpose, doPurpose, feelWants, isPurpose } from './humanPurpose';
import { MAT_STATE, STATE_EMPTY, STATE_GAS, STATE_POWDER, STATE_SOLID } from './materialsTable';

/**
 * A person's everyday life: thirst, hunger and tiredness, and what they do about them.
 * They drink, eat, gather timber, put up a shelter, tend a small garden and sleep.
 */

export type Goal = 'drink' | 'eat' | 'wood' | 'build' | 'farm' | 'sleep' | 'shelter' | 'visit' | 'help' | 'project' | 'plant' | 'repair';

/**
 * A house: two posts, a boarded back wall with a door and a window, and a pitched roof.
 * It goes up one row at a time; each row costs a load of timber.
 */
const WIDE = 17;
const WALL = 13;
const EAVE = 2;
const ROOF_ROWS = 6;
export const HOUSE_COST = WALL + ROOF_ROWS;

function houseRow(row: number): Array<[number, number]> {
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
  grid: Grid, x: number, floor: number, n: number, row: (n: number) => Array<[number, number]>, rng: XorShift32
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
    grid.setCell(wx, wy, MAT.WOOD as MatId, rng);
    grid.seed[i] = part;
    grid.wakeCell(wx, wy);
  }
  return true;
}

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
export const isDoorway = (grid: Grid, i: number): boolean => grid.type[i] === MAT.WOOD && grid.seed[i] >= PART_MIN;

/** Plants are walked past, not climbed over. */
export const isPassablePlant = (id: number): boolean =>
  id === MAT.GRASS || id === MAT.FLOWER || id === MAT.BAMBOO || id === MAT.VINE || id === MAT.SEED;

interface Axes {
  ux: number;
  uy: number;
}

const isFood = (grid: Grid, i: number): boolean => grid.type[i] === MAT.GRASS || grid.type[i] === MAT.FLOWER;
export const isTimber = (grid: Grid, i: number): boolean =>
  (grid.type[i] === MAT.WOOD && !isDoorway(grid, i)) || grid.type[i] === MAT.BAMBOO;
const isDrink = (grid: Grid, i: number): boolean => grid.type[i] === MAT.WATER && grid.data[i] < 10;

/** First cell of column x, within reach of someone whose pelvis is at y, that satisfies `want`. */
function inColumn(grid: Grid, x: number, y: number, want: (g: Grid, i: number) => boolean): number {
  if (x < 0 || x >= grid.width) return -1;
  const top = Math.max(0, y - 7);
  const bottom = Math.min(grid.height - 1, y + 9);
  for (let cy = top; cy <= bottom; cy++) {
    const i = cy * grid.width + x;
    if (want(grid, i)) return i;
    // nothing is reached through solid ground or walls
    const id = grid.type[i];
    const st = MAT_STATE[id];
    if (cy > y && (st === STATE_SOLID || st === STATE_POWDER) && !isPassablePlant(id)) return -1;
  }
  return -1;
}

export function seek(grid: Grid, x: number, y: number, skip: number | undefined, want: (g: Grid, i: number) => boolean): number {
  const shut = [false, false];
  for (let r = 0; r <= SIGHT; r++) {
    for (let s = -1; s <= 1; s += 2) {
      const side = s < 0 ? 0 : 1;
      if (shut[side]) continue;
      const cx = x + r * s;
      if (!(skip !== undefined && Math.abs(cx - skip) < 6) && inColumn(grid, cx, y, want) >= 0) return cx;
      // nothing beyond a wall can be got at
      if (r > 1 && isWall(grid, cx, y)) shut[side] = true;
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
  for (let x = from + step * 2; (to - x) * step > 0; x += step) if (isWall(grid, x, y)) return false;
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
  if (floor < tall + 2) return -1;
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
    if (skip !== undefined && Math.abs(x - skip) < 6) continue;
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
  const built = (b.built ?? 0) >= HOUSE_COST;
  const thirst = b.thirst ?? 0;
  const hunger = b.hunger ?? 0;
  // the order that keeps someone alive: warmth first, then water, food and only then rest
  if (b.chilled && built && b.home !== undefined && pick('shelter', b.home + 9)) return;
  if (thirst > 75 && pick('drink', seek(grid, x, y, skip, isDrink))) return;
  if (hunger > 85 && pick('eat', seek(grid, x, y, skip, isFood))) return;
  if ((b.tired ?? 0) > 70) {
    // if the way home is shut, sleep where they are
    const bed = built && b.home !== undefined ? b.home + 9 : x;
    if (pick('sleep', skip !== undefined && Math.abs(bed - skip) < 6 ? x : bed)) return;
  }
  if (thirst > 45 && thirst >= hunger && pick('drink', seek(grid, x, y, skip, isDrink))) return;
  if (hunger > 45 && pick('eat', seek(grid, x, y, skip, isFood))) return;
  if (thirst > 45 && pick('drink', seek(grid, x, y, skip, isDrink))) return;
  // a damaged home is mended before anything that can wait
  if (built && b.home !== undefined && b.homeY !== undefined && brokenRow(grid, b.home, b.homeY, HOUSE_COST, houseRow) >= 0) {
    if ((b.wood ?? 0) > 0) {
      if (pick('repair', b.home + 9)) return;
    } else if (pick('wood', seek(grid, x, y, skip, isTimber))) return;
  }
  if (!built) {
    const wood = b.wood ?? 0;
    const need = HOUSE_COST - (b.built ?? 0);
    if (wood >= need) {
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
      }
    }
    if (wood < need && pick('wood', seek(grid, x, y, skip, isTimber))) return;
  } else {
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

  const beat = ent.timer + ent.id * 13;
  if (beat % 30 === 0 && !(b.goal === 'sleep' && (b.tired ?? 0) > 5)) decide(grid, ent, b, x, y, people);
  const goal = b.goal as Goal | undefined;
  if (!goal || b.to === undefined) return 'free';

  const dx = b.to - x;
  const reach = goal === 'build' || goal === 'repair' || goal === 'sleep' ? 2 : 4;
  // nobody lies down in a pool: keep going until they are out of it
  const wetBed = goal === 'sleep' && b.submerged > 0;
  if (Math.abs(dx) > reach || wetBed) {
    if (wetBed && Math.abs(dx) <= reach) return 'walk';
    ent.dir = dx > 0 ? 1 : -1;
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
  if (isPurpose(goal)) {
    ent.dir = dx >= 0 ? 1 : -1;
    return doPurpose(grid, ent, b, people, rng);
  }
  if (goal !== 'sleep') ent.dir = dx >= 0 ? 1 : -1;
  if (goal === 'shelter') {
    if (!b.chilled) b.goal = undefined;
    return 'stay';
  }
  b.act = goal === 'sleep' ? 'sleep' : 'work';

  if (goal === 'sleep') {
    b.tired = Math.max(0, (b.tired ?? 0) - 0.07);
    if (b.tired <= 1) b.goal = undefined;
    return 'stay';
  }
  if (beat % workBeat(b, goal === 'farm' ? 'green' : 'craft', goal === 'build' || goal === 'repair' ? 34 : 28) !== 0) return 'stay';

  if (goal === 'repair') {
    const n = b.home === undefined || b.homeY === undefined ? -1 : brokenRow(grid, b.home, b.homeY, HOUSE_COST, houseRow);
    if (n < 0 || (b.wood ?? 0) <= 0 || !raiseRow(grid, b.home!, b.homeY!, n, houseRow, rng)) {
      b.goal = undefined;
      return 'stay';
    }
    b.wood = (b.wood ?? 0) - 1;
    practise(b, 'craft', 0.5);
    return 'stay';
  }

  if (goal === 'build') {
    const n = b.built ?? 0;
    if (b.home === undefined || b.homeY === undefined || n >= HOUSE_COST || (b.wood ?? 0) <= 0) {
      b.goal = undefined;
      return 'stay';
    }
    // someone else started on this ground first: find another plot
    if (n === 0 && buildingPlot(grid, b.home, y) < 0) {
      b.home = undefined;
      b.goal = undefined;
      return 'stay';
    }
    const wy = b.homeY - 1 - n;
    if (!raiseRow(grid, b.home, b.homeY, n, houseRow, rng)) return 'stay';
    b.wood = (b.wood ?? 0) - 1;
    practise(b, 'craft', 0.5);
    b.built = n + 1;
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

  const want = goal === 'drink' ? isDrink : goal === 'eat' ? isFood : isTimber;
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
  if (goal === 'drink') drawWater(grid, cx, y, DRINK_CELLS);
  else {
    grid.eraseCell(cx, cy);
    grid.wakeCell(cx, cy);
  }
  if (goal === 'drink') {
    b.thirst = Math.max(0, (b.thirst ?? 0) - 20);
    if (b.thirst < 5) b.goal = undefined;
  } else if (goal === 'eat') {
    b.hunger = Math.max(0, (b.hunger ?? 0) - 14);
    if (b.hunger < 5) b.goal = undefined;
  } else {
    b.wood = (b.wood ?? 0) + 2;
    // a housed person fetches timber for others, so takes a proper load
    if (b.wood >= ((b.built ?? 0) >= HOUSE_COST ? 6 : HOUSE_COST - (b.built ?? 0))) b.goal = undefined;
  }
  return 'stay';
}

/** Needs grow with time. Going without wears a person down but does not kill. */
export function feelNeeds(ent: Entity, b: BodyState): void {
  feelWants(ent, b);
  // people do not all get thirsty at the same moment
  const own = 0.8 + ((ent.id * 37) % 40) / 100;
  b.thirst = Math.min(100, (b.thirst ?? 20 + ((ent.id * 29) % 30)) + 0.008 * own);
  b.hunger = Math.min(100, (b.hunger ?? 15 + ((ent.id * 53) % 30)) + 0.006 * own);
  if (b.act !== 'sleep') b.tired = Math.min(100, (b.tired ?? (ent.id * 17) % 25) + 0.0045 * own);
  if ((b.thirst >= 100 || b.hunger >= 100) && b.health > 30) b.health -= 0.01;
}
