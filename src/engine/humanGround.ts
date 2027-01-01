/** Finding and reaching things on the land: water, food, timber, stone, and the way to them. */
import { BodyState, MAT } from '../types/sandbox';
import { Grid } from './grid';
import { HOUSE_COST, isDoorway } from './humanHouse';
import { MAT_STATE, STATE_GAS, STATE_POWDER, STATE_SOLID, heatQToCelsius } from './materialsTable';
import { PART, PART_MIN, isTrunkPart, settleTrees } from './plantShape';
import { REGROW_WAIT, storeOf } from './humanTown';
import { type Raw, built as builtWork } from './techTree';
import { XorShift32 } from './rng';
import { buried, incline } from './humanDig';
import { canCut } from './humanSolve';
import { isSettled } from './settle';
import { spared } from './forage';

/** How far people can spot things. */
export const SIGHT = 240;

/** Plants are walked past, not climbed over. */
export const isPassablePlant = (id: number): boolean =>
  id === MAT.GRASS || id === MAT.FLOWER || id === MAT.BAMBOO || id === MAT.TREE || id === MAT.WHEAT || id === MAT.VINE || id === MAT.SEED;

/** Wild greens are eaten; flowers are only there to be looked at. */
export const isFood = (grid: Grid, i: number): boolean => grid.type[i] === MAT.GRASS;

export const isTimber = (grid: Grid, i: number): boolean =>
  (grid.type[i] === MAT.WOOD && !isDoorway(grid, i) && grid.seed[i] !== PART.PLANK) ||
  grid.type[i] === MAT.BAMBOO ||
  (grid.type[i] === MAT.TREE && (grid.seed[i] < PART_MIN || isTrunkPart(grid.seed[i])) && !spared(grid, i % grid.width));

/**
 * A tree comes down in one go: the whole trunk is taken at once, and the leaves it carried go
 * with it. Returns how many lengths of timber it gave.
 */
export function fellTree(grid: Grid, rng: XorShift32, start: number): number {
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
  // once timber is farmed, a felled tree is not left to shoot again
  if (!store.grove) store.stumps.push({ x: cx, wait: REGROW_WAIT, cells: [...cells].sort((p, q) => q[0] - p[0]) });
  for (const i of found) {
    grid.eraseCell(i % w, (i / w) | 0);
    grid.wakeCell(i % w, (i / w) | 0);
  }
  settleTrees(grid, rng);
  return found.size;
}

export const ORES: Raw[] = ['clay', 'coal', 'copper', 'iron'];

export const standingAt = (grid: Grid, kind: string): boolean => builtWork(storeOf(grid), kind);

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
export const isStone = (grid: Grid, i: number): boolean => {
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

/** How far below the pelvis a bucket can be let down for water. */
export const ROPE = 36;

export const isDrink = (grid: Grid, i: number): boolean => grid.type[i] === MAT.WATER && grid.data[i] < 10;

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
export const isRock = (grid: Grid, i: number): boolean => isStone(grid, i) || isQuarry(grid, i);

export const isEarth = (grid: Grid, i: number): boolean => grid.type[i] === MAT.SOIL || grid.type[i] === MAT.WET_SOIL;

/** First cell of column x, within reach of someone whose pelvis is at y, that satisfies `want`. */
/** Only what can be got at from where people walk. */
export const open = (want: (g: Grid, i: number) => boolean) => (g: Grid, i: number): boolean => want(g, i) && !buried(g, i);

export function inColumn(grid: Grid, x: number, y: number, want: (g: Grid, i: number) => boolean): number {
  if (x < 0 || x >= grid.width) return -1;
  const top = Math.max(0, y - 7);
  // a drawn pool sinks as it is drunk, so the arm (and the pail on its rope) goes further there
  const arm = y + (isSettled(storeOf(grid)) ? 18 : 9);
  // water lying deeper still, under open air, is fetched up with a bucket on a rope
  const bottom = Math.min(grid.height - 1, y + ROPE);
  for (let cy = top; cy <= bottom; cy++) {
    const i = cy * grid.width + x;
    if ((cy <= arm || isDrink(grid, i)) && want(grid, i)) return i;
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
export function isWall(grid: Grid, x: number, y: number): boolean {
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

export const isTinder = (id: number): boolean => id === MAT.GRASS || id === MAT.BAMBOO || id === MAT.TREE || id === MAT.VINE || id === MAT.MOSS;

/** Water used up: by one mouthful, and by watering one spot of the garden. */
export const DRINK_CELLS = 2;

export const WATERING_CELLS = 3;

export const BUCKET_CELLS = 8;

/** Farther than this, digging is quicker than the trip to water. */
export const WATER_RUN = 60;

/** A spot well away from trouble, on the side they are already on. */
export function fleeFrom(grid: Grid, from: number, x: number): number {
  const side = x >= from ? 1 : -1;
  // already far enough: stay put
  if (Math.abs(x - from) >= 55) return x;
  return Math.max(4, Math.min(grid.width - 5, from + side * 55));
}

/** Water thrown on a fire: flames within a few cells turn to steam and the spot cools. */
export function throwWater(grid: Grid, x: number, y: number, rng: XorShift32, R: number, wet: boolean): void {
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
