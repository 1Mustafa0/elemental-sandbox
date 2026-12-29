import { MAT, type MatId } from '../types/sandbox';
import type { Grid } from './grid';
import type { XorShift32 } from './rng';

/**
 * Grass, flower, bamboo and trees are drawn from parts. The part of a cell is kept in grid.seed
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
  id === MAT.GRASS || id === MAT.FLOWER || id === MAT.BAMBOO || id === MAT.TREE || id === MAT.WHEAT || id === MAT.WOOD || id === MAT.STONE;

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
  if (id === MAT.TREE) return 17 + ((x * 7) % 5);
  if (id === MAT.BAMBOO) return 15 + ((x * 7) % 5);
  if (id === MAT.WHEAT) return 4 + (x % 2);
  if (id === MAT.FLOWER) return 3 + ((x * 5) % 2);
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

/** A tree is painted differently from the other plants that share its part codes. */
export const TREE_PART_COLOR: Record<number, [number, number, number]> = {
  [PART.STEM]: [112, 76, 44],
  [PART.NODE]: [88, 58, 34],
  [PART.SIDE]: [138, 98, 58],
  [PART.SIDE_NODE]: [112, 76, 44],
  [PART.LEAF]: [62, 142, 58],
  [PART.PETAL_RED]: [44, 112, 52],
  [PART.PETAL_YELLOW]: [94, 172, 68],
};

export const WHEAT_PART_COLOR: Record<number, [number, number, number]> = {
  [PART.STEM]: [196, 168, 76],
  [PART.LEAF]: [160, 170, 70],
  [PART.CENTER]: [240, 190, 60],
  [PART.PETAL_YELLOW]: [252, 220, 112],
};

export const partColor = (id: number, part: number): [number, number, number] | undefined =>
  id === MAT.TREE ? TREE_PART_COLOR[part] : id === MAT.WHEAT ? WHEAT_PART_COLOR[part] : PART_COLOR[part];

/** Leaf or ornament cells of a tree are not timber. */
export const isTrunkPart = (part: number): boolean => !isOrnament(part) || part === PART.SIDE || part === PART.SIDE_NODE;

/** How far the crown reaches past the two trunk columns, from its lowest row up. */
const CROWNS = [
  [1, 2, 3, 4, 5, 6, 6, 5, 4, 2], // broad
  [1, 2, 3, 4, 4, 5, 4, 4, 3, 2, 1], // tall
  [1, 2, 3, 4, 5, 6, 5, 3, 2], // flat topped
];

/**
 * The crown of a tree whose trunk tip is (x, y): the trunk fills columns x and x + 1.
 * Listed bottom row first, and no row reaches more than one cell past the row under it,
 * so every leaf rests on something.
 */
export function crownCells(x: number, y: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  CROWNS[(x * 3) % CROWNS.length].forEach((reach, k) => {
    const cy = y + 3 - k;
    for (let cx = x - reach; cx <= x + 1 + reach; cx++) {
      const shade = (cx * 7 + cy * 13 + ((cx * cy) % 5)) % 9;
      out.push([cx, cy, shade < 2 ? PART.PETAL_RED : shade < 4 ? PART.PETAL_YELLOW : PART.LEAF]);
    }
  });
  return out;
}

function add(grid: Grid, rng: XorShift32, x: number, y: number, id: MatId, part: number): void {
  if (!grid.inBounds(x, y) || y < 1) return;
  const i = y * grid.width + x;
  if (grid.type[i] !== MAT.EMPTY) return;
  grid.setCell(x, y, id, rng);
  grid.seed[i] = part;
  grid.wakeCell(x, y);
}

/** A daisy, a tulip or a spike of lavender, as cells round the tip of the stem. */
export function flowerHead(x: number): Array<[number, number, number]> {
  const kind = (x * 11) % 3;
  if (kind === 1) return [[-1, 0, PART.PETAL_YELLOW], [1, 0, PART.PETAL_YELLOW], [0, -1, PART.PETAL_YELLOW]];
  if (kind === 0) return [[-1, 0, PART.PETAL_RED], [1, 0, PART.PETAL_RED], [-1, -1, PART.PETAL_RED], [1, -1, PART.PETAL_RED]];
  return [[0, -1, PART.PETAL_PURPLE], [-1, 0, PART.PETAL_PURPLE], [0, -2, PART.PETAL_PURPLE]];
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
  } else if (id === MAT.WHEAT) {
    if (level === 2) add(grid, rng, x + side, y, id, PART.LEAF);
    if (level === full) {
      // a heavy golden ear with its whiskers
      grid.seed[i] = PART.CENTER;
      add(grid, rng, x, y - 1, id, PART.CENTER);
      add(grid, rng, x - 1, y, id, PART.PETAL_YELLOW);
      add(grid, rng, x + 1, y, id, PART.PETAL_YELLOW);
      add(grid, rng, x, y - 2, id, PART.PETAL_YELLOW);
    }
  } else if (id === MAT.FLOWER) {
    // a thin stem, one leaf, and a small head of its own kind
    if (level === 2) add(grid, rng, x + side, y, id, PART.LEAF);
    if (level === full) {
      grid.seed[i] = PART.CENTER;
      for (const [dx, dy, part] of flowerHead(x)) add(grid, rng, x + dx, y + dy, id, part);
    }
  } else if (id === MAT.TREE) {
    // a two cell trunk, a few low leaves while young, and a round crown once grown
    const knot = (level * 5 + x) % 7 === 0;
    if (knot) grid.seed[i] = PART.NODE;
    add(grid, rng, x + 1, y, id, knot ? PART.SIDE_NODE : PART.SIDE);
    if (level === 4 || level === 7) add(grid, rng, level === 4 ? x - 1 : x + 2, y, id, PART.LEAF);
    if (level === full) for (const [cx, cy, part] of crownCells(x, y)) add(grid, rng, cx, cy, id, part);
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

/** Whether a tree's trunk stands close enough under a leaf to carry it. */
export function trunkUnder(grid: Grid, x: number, y: number): boolean {
  for (let dy = -3; dy <= 9; dy++) {
    for (let dx = -7; dx <= 7; dx++) {
      if (!grid.inBounds(x + dx, y + dy)) continue;
      const i = (y + dy) * grid.width + x + dx;
      if (grid.type[i] === MAT.TREE && (grid.seed[i] === PART.STEM || grid.seed[i] === PART.NODE)) return true;
    }
  }
  return false;
}

/** A leaf or petal stays while something of its plant, or the ground, is under it. */
export function ornamentHeld(grid: Grid, x: number, y: number, id: number): boolean {
  if (y >= grid.height - 1) return true;
  // a crown hangs from its trunk: without one near, the leaves come down
  if (id === MAT.TREE) return grid.type[(y + 1) * grid.width + x] !== MAT.EMPTY && grid.type[(y + 1) * grid.width + x] !== id ? true : trunkUnder(grid, x, y);
  for (let dx = -1; dx <= 1; dx++) {
    if (!grid.inBounds(x + dx, y + 1)) continue;
    const t = grid.type[(y + 1) * grid.width + x + dx];
    if (t === id || (dx === 0 && t !== MAT.EMPTY)) return true;
  }
  return false;
}

/** How far along its own leaves a crown can reach out from the trunk that carries it. */
const LEAF_REACH = 9;

/**
 * Whatever part of a tree no longer joins its roots comes down: a cut trunk drops with its
 * crown, and leaves with nothing left to carry them wither away.
 */
export function settleTrees(grid: Grid, rng: XorShift32): void {
  const w = grid.width;
  const { type, seed } = grid;
  const trunk = (i: number): boolean => type[i] === MAT.TREE && (seed[i] < PART_MIN || isTrunkPart(seed[i]));
  const all: number[] = [];
  for (let i = 0; i < grid.size; i++) if (type[i] === MAT.TREE) all.push(i);
  if (all.length === 0) return;

  const reach = new Map<number, number>();
  const queue: number[] = [];
  // rooted: trunk standing on something that is not tree, air or gas
  for (const i of all) {
    if (!trunk(i)) continue;
    const under = i + w < grid.size ? type[i + w] : MAT.WALL;
    if (under !== MAT.TREE && under !== MAT.EMPTY && under !== MAT.SMOKE && under !== MAT.STEAM && under !== MAT.FIRE) {
      reach.set(i, 0);
      queue.push(i);
    }
  }
  const spread = (from: number, leaves: boolean): void => {
    const x = from % w;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const n = from + dy * w + dx;
        if (x + dx < 0 || x + dx >= w || n < 0 || n >= grid.size || type[n] !== MAT.TREE || reach.has(n)) continue;
        if (trunk(n) === leaves) continue;
        const far = leaves ? reach.get(from)! + 1 : 0;
        if (far > LEAF_REACH) continue;
        reach.set(n, far);
        queue.push(n);
      }
    }
  };
  // the standing wood first, then the leaves it carries (nearest first)
  for (let k = 0; k < queue.length; k++) spread(queue[k], false);
  for (let k = 0; k < queue.length; k++) spread(queue[k], true);
  if (reach.size === all.length) return;

  // bottom rows first, so a loose crown comes down in one piece
  for (let k = all.length - 1; k >= 0; k--) {
    const i = all[k];
    if (reach.has(i)) continue;
    const x = i % w;
    const y = (i / w) | 0;
    const leaf = !trunk(i);
    const below = i + w < grid.size ? type[i + w] : MAT.WALL;
    if (leaf && (below !== MAT.EMPTY || rng.chance(0.06))) {
      grid.setCell(x, y, MAT.EMPTY, rng);
    } else if (below === MAT.EMPTY) {
      grid.swapCells(i, i + w);
      grid.wakeCell(x, y + 1);
    }
    grid.wakeCell(x, y);
  }
}
