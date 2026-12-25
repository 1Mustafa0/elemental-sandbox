import { MAT, type MatId } from '../types/sandbox';
import type { Grid } from './grid';
import type { XorShift32 } from './rng';

/**
 * Grass, flower and bamboo are drawn from parts. The part of a cell is kept in grid.seed
 * (which travels with the cell); values below PART_MIN are ordinary colour grain.
 */
export const PART_MIN = 240;
export const PART = {
  LEAF: 241,
  PETAL_RED: 242,
  PETAL_YELLOW: 243,
  PETAL_PURPLE: 244,
  CENTER: 245,
  STEM: 246,
  NODE: 247,
  SIDE: 248,
  SIDE_NODE: 249,
  // parts of a house people built (all of them are timber cells)
  ROOF_DARK: 240,
  BOARD: 250,
  BEAM: 251,
  ROOF: 252,
  WINDOW: 253,
  DOOR: 254,
  // a bridge deck laid across a gap: solid underfoot
  PLANK: 255,
} as const;

export const isShapedPlant = (id: number): boolean =>
  id === MAT.GRASS || id === MAT.FLOWER || id === MAT.BAMBOO || id === MAT.WOOD || id === MAT.STONE;

/** Dressed stone in a house wall: blocks with mortar joints. Shared by both renderers. */
export const STONE_BLOCK: [number, number, number] = [166, 160, 150];
export const STONE_QUOIN: [number, number, number] = [126, 121, 114];
export const STONE_MORTAR: [number, number, number] = [104, 99, 94];
export const stonePartColor = (part: number, x: number, y: number): [number, number, number] =>
  y % 3 === 0 || (x + (Math.floor(y / 3) % 2) * 3) % 6 === 0 ? STONE_MORTAR : part === PART.BEAM ? STONE_QUOIN : STONE_BLOCK;

/** Parts that hang off the main column: they never grow by themselves. */
export const isOrnament = (part: number): boolean =>
  (part >= PART.LEAF && part <= PART.PETAL_PURPLE) || part === PART.SIDE || part === PART.SIDE_NODE;

/** Height of a full grown stem above its first cell; neighbours differ a little. */
export function plantHeight(id: MatId, x: number): number {
  if (id === MAT.BAMBOO) return 15 + ((x * 7) % 5);
  if (id === MAT.FLOWER) return 5 + ((x * 5) % 3);
  return 2 + ((x * 7) % 3);
}

/** Colour of each part, shared by both renderers. */
export const PART_COLOR: Record<number, [number, number, number]> = {
  [PART.PLANK]: [176, 126, 72],
  [PART.LEAF]: [96, 186, 66],
  [PART.PETAL_RED]: [236, 56, 78],
  [PART.PETAL_YELLOW]: [250, 208, 52],
  [PART.PETAL_PURPLE]: [190, 110, 235],
  [PART.CENTER]: [168, 98, 30],
  [PART.STEM]: [62, 148, 52],
  [PART.NODE]: [62, 122, 38],
  [PART.SIDE]: [138, 214, 84],
  [PART.SIDE_NODE]: [62, 122, 38],
  [PART.ROOF_DARK]: [138, 52, 44],
  [PART.BOARD]: [122, 92, 72],
  [PART.BEAM]: [92, 58, 34],
  [PART.ROOF]: [178, 70, 54],
  [PART.WINDOW]: [246, 214, 128],
  [PART.DOOR]: [78, 48, 30],
};

function add(grid: Grid, rng: XorShift32, x: number, y: number, id: MatId, part: number): void {
  if (!grid.inBounds(x, y) || y < 1) return;
  const i = y * grid.width + x;
  if (grid.type[i] !== MAT.EMPTY) return;
  grid.setCell(x, y, id, rng);
  grid.seed[i] = part;
  grid.wakeCell(x, y);
}

/** Called when the column of a plant reaches (x, y), `level` cells above its first cell. */
export function growPart(grid: Grid, rng: XorShift32, id: MatId, x: number, y: number, level: number): void {
  const i = y * grid.width + x;
  const full = plantHeight(id, x);
  const side = x % 2 === 0 ? 1 : -1;
  grid.seed[i] = PART.STEM;
  if (id === MAT.GRASS) {
    // a tuft: blades lean out to both sides of the middle one
    for (const s of [side, -side]) {
      const lag = s === side ? 0 : 1;
      if (level === 1 + lag) add(grid, rng, x + s, y, id, PART.LEAF);
      if (level === 2 + lag) add(grid, rng, x + s * 2, y, id, PART.LEAF);
    }
  } else if (id === MAT.FLOWER) {
    if (level === 2) add(grid, rng, x + side, y, id, PART.LEAF);
    if (level === 3) {
      add(grid, rng, x + side * 2, y, id, PART.LEAF);
      add(grid, rng, x - side, y, id, PART.LEAF);
    }
    if (level === full) {
      grid.seed[i] = PART.CENTER;
      const petal = PART.PETAL_RED + ((x * 11) % 3);
      for (const [dx, dy] of [
        [-1, 1], [1, 1], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1], [-1, -1], [1, -1], [-2, -1], [2, -1], [-1, -2], [0, -2], [1, -2],
      ]) {
        add(grid, rng, x + dx, y + dy, id, petal);
      }
    }
  } else {
    // a thick jointed cane with narrow leaves at the joints and the crown
    const node = level % 4 === 0;
    if (node) grid.seed[i] = PART.NODE;
    add(grid, rng, x + 1, y, id, node ? PART.SIDE_NODE : PART.SIDE);
    if (node && level >= 8) {
      const s = level % 8 === 0 ? -1 : 1;
      const from = s < 0 ? x : x + 1;
      add(grid, rng, from + s, y - 1, id, PART.LEAF);
      add(grid, rng, from + s * 2, y - 2, id, PART.LEAF);
    }
    if (level === full) {
      for (const s of [-1, 1]) {
        const from = s < 0 ? x : x + 1;
        add(grid, rng, from + s, y, id, PART.LEAF);
        add(grid, rng, from + s * 2, y - 1, id, PART.LEAF);
        add(grid, rng, from + s * 3, y - 1, id, PART.LEAF);
      }
      add(grid, rng, x, y - 1, id, PART.LEAF);
      add(grid, rng, x + 1, y - 2, id, PART.LEAF);
    }
  }
}

/** A leaf or petal stays while something of its plant, or the ground, is under it. */
export function ornamentHeld(grid: Grid, x: number, y: number, id: number): boolean {
  if (y >= grid.height - 1) return true;
  for (let dx = -1; dx <= 1; dx++) {
    if (!grid.inBounds(x + dx, y + 1)) continue;
    const t = grid.type[(y + 1) * grid.width + x + dx];
    if (t === id || (dx === 0 && t !== MAT.EMPTY)) return true;
  }
  return false;
}
