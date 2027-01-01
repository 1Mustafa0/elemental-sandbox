/**
 * The mine: an incline cut down into the rock from the floor of the gallery, one cell at a time.
 * It falls one row for every two columns, so people walk down it and back out. Whatever ore it
 * passes through is dug out and carried up.
 */
import { MAT, type BodyState } from '../types/sandbox';
import type { Grid } from './grid';
import type { XorShift32 } from './rng';
import { MAT_STATE, STATE_POWDER, STATE_SOLID } from './materialsTable';
import { storeOf } from './humanTown';
import { SEAM, type Raw } from './techTree';

const LENGTH = 62;
const DEEPEST = 28;

/** Where the incline starts and how long it is, or undefined where the land has no mine. */
export function incline(grid: Grid): { x: number; floor: number; long: number } | undefined {
  const mine = storeOf(grid).mine;
  if (!mine) return undefined;
  const x = mine.x0 + 8;
  return { x, floor: mine.floor, long: Math.min(LENGTH, mine.x1 - x) };
}

export const depthAt = (k: number): number => Math.min(DEEPEST, (k >> 1) + 1);

const solidCell = (grid: Grid, i: number): boolean => MAT_STATE[grid.type[i]] === STATE_SOLID || MAT_STATE[grid.type[i]] === STATE_POWDER;

/**
 * Rock and ore under the gallery floor where the incline runs. It is only got at by cutting down
 * to it from the face, never picked out from up on top.
 */
export function buried(grid: Grid, i: number): boolean {
  const cut = incline(grid);
  if (!cut) return false;
  const x = i % grid.width;
  return x >= cut.x - 2 && x < cut.x + cut.long + 2 && ((i / grid.width) | 0) >= cut.floor;
}

/** The first column still to be cut, or -1 once the incline is finished. */
export function face(grid: Grid): number {
  const cut = incline(grid);
  if (!cut) return -1;
  for (let k = 0; k < cut.long; k++) {
    for (let y = cut.floor; y < Math.min(grid.height, cut.floor + depthAt(k)); y++) if (solidCell(grid, y * grid.width + cut.x + k)) return k;
  }
  return -1;
}

/**
 * A finished incline does not finish the mine: further veins are found in the rock under it. Each
 * is worked from the incline floor above, and the hole is packed with spoil, so the way stays sound.
 */
export interface Vein { k: number; raw: Raw; left: number }
const VEIN = 40;

/** The vein in hand once the incline is cut, opening the next one when it is spent. */
export function openVein(grid: Grid): Vein | undefined {
  const cut = incline(grid);
  if (!cut || face(grid) >= 0) return undefined;
  const store = storeOf(grid);
  if (store.vein && store.vein.left > 0) return store.vein;
  // whichever ore the village has least of; the miners never run out of work
  const raw = (['coal', 'copper', 'iron'] as Raw[]).sort((a, b) => (store.mats?.[a] ?? 0) - (store.mats?.[b] ?? 0))[0];
  store.veins = (store.veins ?? 0) + 1;
  return (store.vein = { k: 10 + ((store.veins * 17) % Math.max(1, cut.long - 16)), raw, left: VEIN });
}

/** One blow at a vein. True when the basket is ready to be carried up. */
export function strikeVein(grid: Grid, b: BodyState, vein: Vein): boolean {
  // one kind to a basket: another sort waits for the next trip
  if (b.haul && b.haul.kind !== vein.raw) return true;
  const n = Math.min(vein.left, 2 + (b.metal ?? 0));
  vein.left -= n;
  b.haul = { kind: vein.raw, n: (b.haul?.n ?? 0) + n };
  b.mined = true;
  return vein.left <= 0 || b.haul.n >= 8 + 2 * (b.metal ?? 0);
}

/** Down in the working, below the level of the gallery. */
export function inMine(grid: Grid, x: number, feet: number): boolean {
  const cut = incline(grid);
  return !!cut && x >= cut.x - 2 && x < cut.x + cut.long + 2 && feet > cut.floor + 1;
}

const ORE_OF = new Map<number, Raw>((Object.entries(SEAM) as Array<[Raw, number]>).map(([raw, id]) => [id, raw]));

/**
 * One blow at the face. Rock is thrown aside; ore goes in the digger's basket. True when the
 * basket is ready to be carried up.
 */
export function strike(grid: Grid, rng: XorShift32, b: BodyState, k: number): boolean {
  const cut = incline(grid)!;
  const x = cut.x + k;
  // the engine pumps and winds: far more comes up on each trip
  const steam = storeOf(grid).tech?.includes('steam') ? 1 : 0;
  const drill = storeOf(grid).tech?.includes('drill') ? 1 : 0;
  const basket = 8 + 2 * (b.metal ?? 0) + 8 * steam + 10 * drill;
  let blows = 5 + 2 * (b.metal ?? 0) + 4 * steam + 6 * drill;
  for (let y = cut.floor; y < Math.min(grid.height, cut.floor + depthAt(k)) && blows > 0; y++) {
    const i = y * grid.width + x;
    if (!solidCell(grid, i) || grid.type[i] === MAT.WALL) continue;
    const ore = ORE_OF.get(grid.type[i]);
    if (ore) {
      // one kind to a basket: another sort waits for the next trip
      if (b.haul && b.haul.kind !== ore) return true;
      b.haul = { kind: ore, n: (b.haul?.n ?? 0) + 1 };
      b.mined = true;
    }
    // some of the rock cut away is good building stone, set by with the ore
    if (grid.type[i] === MAT.STONE && (x + y) % 6 === 0) {
      const pile = (storeOf(grid).pile ??= {});
      if ((pile.stone ?? 0) + (storeOf(grid).mats?.stone ?? 0) < 20) pile.stone = (pile.stone ?? 0) + 1;
    }
    grid.setCell(x, y, MAT.EMPTY, rng);
    grid.wakeCell(x, y);
    blows--;
  }
  return (b.haul?.n ?? 0) >= basket;
}

/** Where the diggers leave what they bring up, on the gallery floor just short of the incline. */
export const mineHead = (grid: Grid): number => (incline(grid)?.x ?? 0) - 6;

export const piled = (grid: Grid): number => Object.values(storeOf(grid).pile ?? {}).reduce<number>((n, v) => n + (v ?? 0), 0);

/** What one trip from the mine can take: an armful, or a cartload once there are wheels. */
export const porterLoad = (cart: boolean): number => (cart ? 16 : 6);
