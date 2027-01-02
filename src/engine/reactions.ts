import { Entity, MAT, MatId } from '../types/sandbox';
import { Grid } from './grid';
import { soundEvents } from './audio';
import {
  MAT_FLAGS,
  MAT_STATE,
  MFLAG_ACID_RESISTANT,
  MFLAG_MOVABLE_TAP,
  MFLAG_STRONG,
  MOVABLE_RANDOM_POOL,
  SLOW_BURN_LIFE,
  STATE_GAS,
  STATE_LIQUID,
  STATE_POWDER,
  celsiusToHeatQ,
  HEAT_Q_TO_C,
  heatQToCelsius,
  STATE_SOLID,
} from './materialsTable';
import { PART, growPart, isOrnament, ornamentHeld, plantHeight, trunkUnder } from './plantShape';
import { XorShift32 } from './rng';
import {
  CHUNK_MASK,
  CHUNK_SHIFT,
  CHUNK_SIZE,
  EXPLOSION_CLEAR_RATIO,
  EXPLOSION_STRONG_SURVIVE_RATIO,
} from './tuning';

// Preallocated 4-way cardinal offsets (avoids per-cell array literal allocations)
const DX4 = new Int8Array([0, 0, -1, 1]);
const DY4 = new Int8Array([-1, 1, 0, 0]);
// Liquid families that mix with each other: 1 = aqueous, 2 = hydrocarbons / waxes
const LIQ_FAMILY = new Uint8Array(256);
LIQ_FAMILY[MAT.WATER] = 1;
LIQ_FAMILY[MAT.SALT_WATER] = 1;
LIQ_FAMILY[MAT.OIL] = 2;
LIQ_FAMILY[MAT.PETROL] = 2;
LIQ_FAMILY[MAT.PARAFFIN] = 2;
LIQ_FAMILY[MAT.LIQUID_WAX] = 2;
const DX4_ACID = new Int8Array([0, -1, 1, 0]);
const DY4_ACID = new Int8Array([1, 0, 0, -1]);
const DX4_RUST = new Int8Array([0, -1, 1, 0]);
const DY4_RUST = new Int8Array([-1, 0, 0, 1]);

const HEAT_45C_Q = celsiusToHeatQ(45);
const HEAT_300C_Q = celsiusToHeatQ(300);
const HEAT_380C_Q = celsiusToHeatQ(380);
const HEAT_650C_Q = celsiusToHeatQ(650);
const HEAT_1900C_Q = celsiusToHeatQ(1900);
const HEAT_2000C_Q = celsiusToHeatQ(2000);
const HEAT_2250C_Q = celsiusToHeatQ(2250);
const HEAT_2300C_Q = celsiusToHeatQ(2300);
const HEAT_2400C_Q = celsiusToHeatQ(2400);
const HEAT_1320C_Q = celsiusToHeatQ(1320);

export interface ReactionHooks {
  onBoom?: (power: number) => void;
  /** Starts a nuclear blast if there is enough uranium here; false means a normal explosion. */
  onNuke?: (x: number, y: number) => boolean;
  spawnEntity: (kind: Entity['kind'], x: number, y: number, vx?: number, vy?: number) => Entity | null;
  entities: Entity[];
  spawnSpark?: (x: number, y: number, vx: number, vy: number, life?: number, r?: number, g?: number, b?: number) => void;
  spawnEmber?: (x: number, y: number, vx: number, vy: number, life?: number, r?: number, g?: number, b?: number) => void;
  spawnFlash?: (x: number, y: number, maxRadius: number, life?: number, r?: number, g?: number, b?: number) => void;
}

/** A little water landing on a lot of acid: it boils instantly and throws acid droplets. */
function splashOnWaterAdded(grid: Grid, rng: XorShift32, x: number, y: number): boolean {
  const w = grid.width;
  let drop = -1;
  for (let d = 0; d < 4; d++) {
    const nx = x + DX4_ACID[d];
    const ny = y + DY4_ACID[d];
    if (!grid.inBounds(nx, ny)) continue;
    const nid = grid.type[ny * w + nx];
    if (nid === MAT.WATER || nid === MAT.SALT_WATER) drop = ny * w + nx;
  }
  // data 1 marks acid that already went into a body of water: it has been tempered
  if (drop < 0 || grid.data[y * w + x] === 1) return false;
  // only a wide resting pool reacts this way, not a thin stream of acid being poured
  for (let dx = -3; dx <= 3; dx++) {
    if (!grid.inBounds(x + dx, y + 1)) continue;
    const under = grid.type[(y + 1) * w + x + dx];
    if (under === MAT.EMPTY || under === MAT.WATER || under === MAT.SALT_WATER) return false;
  }
  let acid = 0;
  let water = 0;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (!grid.inBounds(x + dx, y + dy)) continue;
      const id = grid.type[(y + dy) * w + x + dx];
      if (id === MAT.ACID) acid++;
      else if (id === MAT.WATER || id === MAT.SALT_WATER) water++;
    }
  }
  if (acid < 10 || water > 3 || !rng.chance(0.9)) return false;
  // the water must be a fresh drop, not the underside of a pool
  let body = 0;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const bx = (drop % w) + dx;
      const by = ((drop / w) | 0) + dy;
      if (!grid.inBounds(bx, by)) continue;
      const id = grid.type[by * w + bx];
      if (id === MAT.WATER || id === MAT.SALT_WATER) body++;
    }
  }
  if (body > 12) {
    grid.data[y * w + x] = 1;
    return false;
  }
  const px = drop % w;
  const py = (drop / w) | 0;
  let air = false;
  for (let d = 0; d < 4; d++) {
    const nx = px + DX4_ACID[d];
    const ny = py + DY4_ACID[d];
    if (!grid.inBounds(nx, ny)) continue;
    const id = grid.type[ny * w + nx];
    if (id === MAT.EMPTY || id === MAT.STEAM) air = true;
  }
  if (!air) return false;

  grid.setCell(drop % w, (drop / w) | 0, MAT.STEAM, rng, 130);
  // fling this acid cell and a couple of its neighbours up into the air
  for (let k = 0; k < 6; k++) {
    const sx = k === 0 ? x : x + rng.nextInt(5) - 2;
    const sy = k === 0 ? y : y + rng.nextInt(2);
    if (!grid.inBounds(sx, sy) || grid.type[sy * w + sx] !== MAT.ACID) continue;
    const tx = sx + rng.nextInt(17) - 8;
    const ty = sy - 3 - rng.nextInt(9);
    if (!grid.inBounds(tx, ty) || grid.type[ty * w + tx] !== MAT.EMPTY) continue;
    grid.swapCellsXY(sx, sy, sy * w + sx, tx, ty, ty * w + tx);
    grid.heat[ty * w + tx] = HEAT_45C_Q;
    grid.wakeCell(tx, ty);
  }
  // some of the acid is used up diluting
  if (grid.type[y * w + x] === MAT.ACID && rng.chance(0.15)) grid.setCell(x, y, MAT.WATER, rng, 95);
  grid.wakeCell(x, y);
  return true;
}

/** Returns true when the acid cell moved or was diluted away. */
function mixAcid(grid: Grid, rng: XorShift32, x: number, y: number, i: number): boolean {
  const w = grid.width;
  const watery = (cx: number, cy: number) => {
    if (!grid.inBounds(cx, cy)) return false;
    const t = grid.type[cy * w + cx];
    return t === MAT.WATER || t === MAT.SALT_WATER;
  };
  if (!watery(x, y - 1) && !watery(x - 1, y) && !watery(x + 1, y) && !watery(x, y + 1)) return false;
  grid.wakeCell(x, y);

  let water = 0;
  let acid = 0;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      if (watery(x + dx, y + dy)) water++;
      else if (grid.inBounds(x + dx, y + dy) && grid.type[(y + dy) * w + x + dx] === MAT.ACID) acid++;
    }
  }
  // each acid cell needs two cells of fresh water to tame it, so equal parts stay partly acid
  if (water > 2 * acid && water >= 8 && rng.chance(0.25)) {
    const fresh: number[] = [];
    for (let dy = -3; dy <= 3 && fresh.length < 2; dy++) {
      for (let dx = -3; dx <= 3 && fresh.length < 2; dx++) {
        if (watery(x + dx, y + dy) && grid.data[(y + dy) * w + x + dx] < SOLUTE_ROOM) fresh.push((y + dy) * w + x + dx);
      }
    }
    // convection brings fresh water from further off
    for (let k = 0; k < 24 && fresh.length < 2; k++) {
      const fx = x + rng.nextInt(51) - 25;
      const fy = y + rng.nextInt(49) - 40;
      const at = fy * w + fx;
      if (watery(fx, fy) && grid.data[at] < SOLUTE_ROOM && !fresh.includes(at)) fresh.push(at);
    }
    if (fresh.length < 2) return false;
    // the acid does not vanish: it stays dissolved, tinting the water until it spreads out
    for (const k of fresh) grid.data[k] += SOLUTE_SHARE;
    grid.type[i] = MAT.WATER;
    grid.data[i] = SOLUTE_SHARE;
    grid.hasSolute = true;
    if (grid.heat[i] < HEAT_45C_Q) grid.heat[i] = HEAT_45C_Q;
    return true;
  }
  if (rng.chance(0.15)) {
    const tx = x + rng.nextInt(7) - 3;
    const ty = y + rng.nextInt(13) - 8;
    // never scatter specks into solution that cannot take them: the rest stays one liquid layer
    if (watery(tx, ty) && grid.data[ty * w + tx] < SOLUTE_ROOM) {
      grid.swapCellsXY(x, y, i, tx, ty, ty * w + tx);
      grid.wakeCell(tx, ty);
      return true;
    }
  }
  return false;
}

/**
 * Acid and water mix in any proportion, so water keeps taking acid until the solution is strong
 * (the data byte holds up to 255); one acid cell is shared as three SHAREs.
 */
const SOLUTE_ROOM = 188;
const SOLUTE_SHARE = 67;

const PUSH_REACH = 5000;
let pushSeen = new Int32Array(0);
let pushQueue = new Int32Array(0);
let pushStamp = 0;

/** Adds one gas cell at the nearest empty spot connected to the source through its own gas. */
function pushGas(grid: Grid, rng: XorShift32, from: number, gas: MatId): void {
  const w = grid.width;
  const n = w * grid.height;
  if (pushSeen.length < n) {
    pushSeen = new Int32Array(n);
    pushQueue = new Int32Array(n);
  }
  const mark = ++pushStamp;
  pushSeen[from] = mark;
  pushQueue[0] = from;
  let tail = 1;
  for (let head = 0; head < tail && head < PUSH_REACH; head++) {
    const i = pushQueue[head];
    const x = i % w;
    for (let d = 0; d < 4; d++) {
      const k = d === 0 ? (x > 0 ? i - 1 : -1) : d === 1 ? (x < w - 1 ? i + 1 : -1) : d === 2 ? i - w : i + w;
      if (k < 0 || k >= n || pushSeen[k] === mark) continue;
      pushSeen[k] = mark;
      if (grid.type[k] === MAT.EMPTY) {
        grid.setCell(k % w, (k / w) | 0, gas, rng);
        return;
      }
      if (grid.type[k] === gas) pushQueue[tail++] = k;
    }
  }
}

function isFluidOrPowder(id: MatId): boolean {
  const st = MAT_STATE[id];
  return st === STATE_POWDER || st === STATE_LIQUID;
}

function isLiquid(id: MatId): boolean {
  return MAT_STATE[id] === STATE_LIQUID;
}

function isGas(id: MatId): boolean {
  return MAT_STATE[id] === STATE_GAS;
}

/**
 * Combustion products, as the reaction a player would expect:
 *  wood/plants  -> ash (mineral residue), charcoal, smoke (CO2 + soot)
 *  hydrocarbons -> smoke (CO2 + soot) and steam (H2O)
 *  hydrogen     -> steam only (2 H2 + O2 -> 2 H2O)
 *  magnesium    -> ash (magnesium oxide)
 * Returns the material left behind, or MAT.EMPTY for "nothing solid or visible".
 */
export function combustionResidue(id: MatId, rng: XorShift32): MatId {
  const r = rng.nextFloat();
  switch (id) {
    case MAT.WOOD:
      return r < 0.55 ? MAT.ASH : r < 0.67 ? MAT.COAL : MAT.SMOKE;
    case MAT.TREE:
      return r < 0.55 ? MAT.ASH : r < 0.65 ? MAT.COAL : MAT.SMOKE;
    case MAT.WHEAT:
      return r < 0.4 ? MAT.ASH : MAT.SMOKE;
    case MAT.BAMBOO:
      return r < 0.5 ? MAT.ASH : r < 0.58 ? MAT.COAL : MAT.SMOKE;
    case MAT.COAL:
      return r < 0.85 ? MAT.ASH : MAT.SMOKE;
    case MAT.OIL:
      return r < 0.55 ? MAT.SMOKE : r < 0.8 ? MAT.STEAM : r < 0.9 ? MAT.ASH : MAT.EMPTY;
    case MAT.PETROL:
    case MAT.PROPANE:
      return r < 0.4 ? MAT.SMOKE : r < 0.7 ? MAT.STEAM : MAT.EMPTY;
    case MAT.WAX:
    case MAT.LIQUID_WAX:
    case MAT.PARAFFIN:
      return r < 0.5 ? MAT.SMOKE : r < 0.75 ? MAT.STEAM : MAT.EMPTY;
    case MAT.HYDROGEN:
      return r < 0.7 ? MAT.STEAM : MAT.EMPTY;
    case MAT.MAGNESIUM:
      return MAT.ASH;
    case MAT.WICK:
    case MAT.FUSE:
      return r < 0.7 ? MAT.ASH : MAT.SMOKE;
    case MAT.SAWDUST:
      return r < 0.7 ? MAT.ASH : MAT.SMOKE;
    case MAT.THERMITE:
      return MAT.ASH;
    default:
      // grass, vine, flower, moss, lilypad, lotus, seeds, silk...
      return r < 0.6 ? MAT.ASH : MAT.SMOKE;
  }
}

export function explodeGrid(
  grid: Grid,
  rng: XorShift32,
  cx: number,
  cy: number,
  radius: number,
  heatC: number,
  leaveFire: boolean,
  hooks: ReactionHooks
): void {
  hooks.onBoom?.(radius / 10);
  const w = grid.width;
  const r2 = radius * radius;
  const heatQ = celsiusToHeatQ(heatC);
  const halfHeatC = heatC * 0.5;

  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const d2 = dx * dx + dy * dy;
      if (d2 > r2) continue;
      const nx = cx + dx;
      const ny = cy + dy;
      if (!grid.inBounds(nx, ny)) continue;
      const i = ny * w + nx;
      const id = grid.type[i];
      if (id === MAT.INDESTRUCTIBLE) continue;

      const distNorm = Math.sqrt(d2) / radius;
      if ((MAT_FLAGS[id] & MFLAG_STRONG) !== 0 && distNorm > EXPLOSION_STRONG_SURVIVE_RATIO) {
        grid.addHeatC(i, heatC * 0.4);
        grid.wakeCell(nx, ny);
        continue;
      }
      if (id === MAT.URANIUM) {
        // Fuel caught in a blast melts into molten core material instead of vanishing.
        grid.setCell(nx, ny, MAT.LAVA, rng, 1700);
        grid.wakeCell(nx, ny);
        continue;
      }
      if (id === MAT.C4 || id === MAT.GUNPOWDER) {
        grid.heat[i] = HEAT_2000C_Q;
        grid.wakeCell(nx, ny);
        continue;
      }
      if (distNorm < EXPLOSION_CLEAR_RATIO) {
        if (leaveFire && rng.chance(0.45)) {
          grid.setCell(nx, ny, distNorm < 0.3 ? MAT.BLUE_FIRE : MAT.FIRE, rng, heatC);
        } else {
          grid.setCell(nx, ny, rng.chance(0.3) ? MAT.SMOKE : MAT.EMPTY, rng, halfHeatC);
        }
      } else {
        grid.addHeatC(i, heatC * (1 - distNorm));
        grid.heat[i] = Math.max(grid.heat[i], Math.min(255, heatQ));
        grid.wakeCell(nx, ny);
      }
    }
  }

  hooks.spawnFlash?.(cx, cy, radius * 1.75, 14, 1.0, 0.72, 0.34);
  if (hooks.spawnSpark) {
    const sparkTotal = Math.min(20, Math.max(8, radius));
    for (let s = 0; s < sparkTotal; s++) {
      const ang = rng.nextFloat() * Math.PI * 2;
      const spd = 0.8 + rng.nextFloat() * 2.6;
      hooks.spawnSpark(
        cx,
        cy,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd - 0.6,
        14 + rng.nextInt(14),
        1.0,
        0.78,
        0.3
      );
    }
  }

  // Knock entities away
  const maxRange = radius * 2.2;
  for (let k = 0; k < hooks.entities.length; k++) {
    const ent = hooks.entities[k];
    const dx = ent.x - cx;
    const dy = ent.y - cy;
    const dist = Math.hypot(dx, dy);
    if (dist < maxRange && dist > 0.1) {
      const force = ((maxRange - dist) / maxRange) * 4.5;
      ent.vx += (dx / dist) * force;
      ent.vy += (dy / dist) * force - 1.5;
    }
  }
}

/**
 * Processes exceptional material behaviors for cell (x, y) at index i.
 * Returns true if the cell finished its action (moved, died, consumed, or static special),
 * or false if general kinematics (Powder/Liquid/Gas movement) should still run afterward.
 */
const PIPE_MAX = 900;
const pipeQ = new Int32Array(PIPE_MAX + 8);
const pipeScore = new Int32Array(PIPE_MAX + 8);
let pipeSeen = new Uint32Array(0);
let pipePar = new Int32Array(0);
let pipeStamp = 0;

/** Surfaces a vine can cling to: soil and any firm solid that is not itself a plant. */
function isVineSupport(id: number): boolean {
  if (id === MAT.SOIL || id === MAT.WET_SOIL) return true;
  if (id === MAT.EMPTY || MAT_STATE[id] !== STATE_SOLID) return false;
  return !(id >= MAT.GRASS && id <= MAT.LOTUS_FLOWER);
}

/** Land plants die when buried under loose material or left under standing liquid. */
function dieIfSmothered(grid: Grid, rng: XorShift32, x: number, y: number): boolean {
  if (y < 1) return false;
  const w = grid.width;
  const above = grid.type[(y - 1) * w + x];
  if (above === MAT.EMPTY) return false;
  const buried = MAT_STATE[above] === STATE_POWDER && above !== MAT.SEED;
  const drowned = isLiquid(above) && y > 1 && isLiquid(grid.type[(y - 2) * w + x]);
  if (!buried && !drowned) return false;
  grid.wakeCell(x, y);
  if (!rng.chance(0.015)) return false;
  grid.eraseCell(x, y);
  return true;
}

/** A blocked tap gets to push once per delivery tick, for up to this many of them at once. */
const TAP_BATCH = 6;
let tapTick = -1;
let tapSeen = new Int32Array(0);
let tapQueue = new Int32Array(0);
let tapStamp = 0;
const tapSpots = new Int32Array(TAP_BATCH);

/**
 * A tap whose mouth is under its own liquid still delivers, as a mains tap does: it forces the
 * liquid along to the lowest free spots it can reach, so the level keeps rising until whatever
 * holds it is full, then spills over.
 */
function pushLiquid(grid: Grid, rng: XorShift32, tick: number, from: number, id: MatId): void {
  // searching a big body of water is work: a few times a second is plenty, and taps take turns
  if (tick - tapTick < 6 && tick >= tapTick) return;
  tapTick = tick;
  const w = grid.width;
  const h = grid.height;
  if (tapSeen.length !== w * h) {
    tapSeen = new Int32Array(w * h);
    tapQueue = new Int32Array(w * h);
  }
  const stamp = ++tapStamp;
  const flip = rng.chance(0.5) ? -1 : 1;
  let head = 0;
  let tail = 0;
  let found = 0;
  let worst = 0; // the highest of the spots kept, replaced first
  tapQueue[tail++] = from;
  tapSeen[from] = stamp;
  while (head < tail) {
    const cur = tapQueue[head++];
    const cx = cur % w;
    const cy = (cur / w) | 0;
    for (let d = 0; d < 4; d++) {
      const nx = cx + (d === 1 ? -flip : d === 2 ? flip : 0);
      const ny = cy + (d === 0 ? 1 : d === 3 ? -1 : 0);
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const ni = ny * w + nx;
      if (tapSeen[ni] === stamp) continue;
      tapSeen[ni] = stamp;
      const t = grid.type[ni];
      if (t === MAT.EMPTY) {
        if (found < TAP_BATCH) tapSpots[found++] = ni;
        else if (ny > ((tapSpots[worst] / w) | 0)) tapSpots[worst] = ni;
        else continue;
        if (found === TAP_BATCH) {
          worst = 0;
          for (let k = 1; k < TAP_BATCH; k++) if (tapSpots[k] / w < tapSpots[worst] / w) worst = k;
        }
      } else if (t === id || (t === MAT.TAP && grid.getTapMat(ni) === id)) tapQueue[tail++] = ni;
    }
  }
  // lowest first, never more than four at once so one tap stays gentle
  for (let n = 0; n < 4 && found > 0; n++) {
    let low = 0;
    for (let k = 1; k < found; k++) if (((tapSpots[k] / w) | 0) > ((tapSpots[low] / w) | 0)) low = k;
    const ni = tapSpots[low];
    grid.setCell(ni % w, (ni / w) | 0, id, rng);
    tapSpots[low] = tapSpots[--found];
  }
}

/**
 * Ore is metal locked to oxygen: it takes carbon as well as heat to free it. Burning coal
 * (or coal beside very hot ore) takes the oxygen and leaves as gas. Iron needs a fuller
 * charge of coal than copper.
 */
function smeltOre(grid: Grid, rng: XorShift32, x: number, y: number, i: number, id: MatId): boolean {
  const iron = id === MAT.IRON_ORE;
  const hot = HEAT_Q_TO_C[grid.heat[i]] >= (iron ? 1200 : 1000);
  let burning = 0;
  let cx = -1;
  let cy = -1;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (!grid.inBounds(nx, ny)) continue;
      const ni = ny * grid.width + nx;
      if (grid.type[ni] !== MAT.COAL) continue;
      if (grid.data[ni] > 0) burning++;
      else if (!hot) continue;
      cx = nx;
      cy = ny;
    }
  }
  if (cx < 0 || !(hot || burning >= (iron ? 2 : 1))) return false;
  grid.wakeCell(x, y);
  if (!rng.chance(iron ? 0.03 : 0.08)) return false;
  grid.setCell(x, y, iron ? MAT.MOLTEN_METAL : MAT.MOLTEN_COPPER, rng, iron ? 1600 : 1200);
  grid.setCell(cx, cy, MAT.SMOKE, rng, 300);
  return true;
}

/** A flame or bed of burning coal beside clay slowly bakes it into brick. */
function fireClay(grid: Grid, rng: XorShift32, x: number, y: number): boolean {
  for (let d = 0; d < 4; d++) {
    const nx = x + DX4[d];
    const ny = y + DY4[d];
    if (!grid.inBounds(nx, ny)) continue;
    const ni = ny * grid.width + nx;
    const n = grid.type[ni];
    if (n !== MAT.FIRE && n !== MAT.BLUE_FIRE && !(n === MAT.COAL && grid.data[ni] > 0)) continue;
    if (!rng.chance(0.12)) return false;
    grid.setCell(x, y, MAT.WALL, rng, 500);
    return true;
  }
  return false;
}

export function processSpecialReaction(
  grid: Grid,
  rng: XorShift32,
  tickCount: number,
  x: number,
  y: number,
  i: number,
  id: MatId,
  disabled: boolean,
  hooks: ReactionHooks
): boolean {
  const w = grid.width;
  const h = grid.height;

  if (id === MAT.COPPER_ORE || id === MAT.IRON_ORE) return smeltOre(grid, rng, x, y, i, id);
  if (id === MAT.CLAY) return fireClay(grid, rng, x, y);

  if (id === MAT.TAP) {
    if (disabled) return true;
    let src = grid.getTapMat(i);
    if (src === 0) {
      for (let d = 0; d < 4; d++) {
        const nx = x + DX4[d];
        const ny = y + DY4[d];
        if (grid.inBounds(nx, ny)) {
          const nid = grid.type[ny * w + nx];
          if ((MAT_FLAGS[nid] & MFLAG_MOVABLE_TAP) !== 0) {
            src = nid;
            grid.setTapMat(i, src);
            grid.wakeCell(x, y);
            break;
          }
        }
      }
    }
    if (src > 0) {
      grid.wakeCell(x, y);
      // a pressurised gas line delivers faster than a dripping liquid tap
      if (MAT_STATE[src] === STATE_GAS || tickCount % 3 === 0) {
        if (src === MAT.ENT_FROG || src === MAT.ENT_FIREFLY) {
          if (rng.chance(0.12) && y + 1 < h && grid.type[i + w] === MAT.EMPTY) {
            hooks.spawnEntity(src === MAT.ENT_FROG ? 'frog' : 'firefly', x, y + 1);
          }
        } else {
          let placed = false;
          // down first, then either side with no favourite, then up
          const flip = rng.chance(0.5) ? -1 : 1;
          for (let d = 0; d < 4; d++) {
            const nx = x + DX4_ACID[d] * flip;
            const ny = y + DY4_ACID[d];
            if (grid.inBounds(nx, ny) && grid.type[ny * w + nx] === MAT.EMPTY) {
              grid.setCell(nx, ny, src, rng);
              placed = true;
              break;
            }
          }
          // the line is under pressure: it shoves gas out to wherever there is still room
          if (!placed && MAT_STATE[src] === STATE_GAS) pushGas(grid, rng, i, src);
          else if (!placed && MAT_STATE[src] === STATE_LIQUID) pushLiquid(grid, rng, tickCount, i, src);
        }
      }
    }
    return true;
  }

  if (id === MAT.RANDOM_TAP) {
    if (disabled) return true;
    grid.wakeCell(x, y);
    if (tickCount % 4 === 0) {
      const pick = MOVABLE_RANDOM_POOL[rng.nextInt(MOVABLE_RANDOM_POOL.length)];
      for (let d = 0; d < 4; d++) {
        const nx = x + DX4_ACID[d];
        const ny = y + DY4_ACID[d];
        if (grid.inBounds(nx, ny) && grid.type[ny * w + nx] === MAT.EMPTY) {
          grid.setCell(nx, ny, pick, rng);
          break;
        }
      }
    }
    return true;
  }

  if (id === MAT.VOLCANO) {
    grid.wakeCell(x, y);
    if (rng.chance(0.08) && y > 1) {
      const nx = x + (rng.nextInt(3) - 1);
      const ny = y - 1;
      if (grid.inBounds(nx, ny) && grid.type[ny * w + nx] === MAT.EMPTY) {
        grid.setCell(nx, ny, rng.chance(0.72) ? MAT.LAVA : MAT.SMOKE, rng, 1320);
        grid.heat[ny * w + nx] = HEAT_1320C_Q;
      }
    }
    return true;
  }

  if (id === MAT.DRAIN) {
    if (disabled) return true;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX4[d];
      const ny = y + DY4[d];
      if (grid.inBounds(nx, ny)) {
        const ni = ny * w + nx;
        if (isFluidOrPowder(grid.type[ni])) {
          grid.eraseCell(nx, ny);
        }
      }
    }
    return true;
  }

  if (id === MAT.PUMP) {
    if (disabled) return true;
    // Pump pipe (any thickness): connected pump cells form one pipe. A cell that touches liquid
    // draws it in and releases it at the far, dry end of the pipe.
    if ((tickCount + x) % 2 !== 0) return true;
    let src = -1;
    if (isLiquid(grid.type[i + w])) src = i + w;
    else if (x > 0 && isLiquid(grid.type[i - 1])) src = i - 1;
    else if (x < w - 1 && isLiquid(grid.type[i + 1])) src = i + 1;
    else if (y > 0 && isLiquid(grid.type[i - w])) src = i - w;
    if (src < 0) return true;
    grid.wakeCell(x, y);

    const n = w * h;
    if (pipeSeen.length !== n) {
      pipeSeen = new Uint32Array(n);
      pipePar = new Int32Array(n);
      pipeStamp = 0;
    }
    pipeStamp++;
    let qh = 0;
    let qt = 0;
    pipeQ[qt++] = i;
    pipeSeen[i] = pipeStamp;
    pipePar[i] = -1;
    let bestOut = -1;
    let bestDist = 0;
    let bestScore = -9999;
    let dist = 0;
    let levelEnd = 1;
    while (qh < qt && qt < PIPE_MAX) {
      if (qh === levelEnd) {
        dist++;
        levelEnd = qt;
      }
      const c = pipeQ[qh++];
      const cx = c % w;
      const nb0 = c >= w ? c - w : -1;
      const nb1 = c + w < n ? c + w : -1;
      const nb2 = cx > 0 ? c - 1 : -1;
      const nb3 = cx < w - 1 ? c + 1 : -1;
      let wet = false;
      let out = -1;
      const par = pipePar[c];
      const pref = par >= 0 ? c + (c - par) : -1;
      for (let k = 0; k < 4; k++) {
        const nb = k === 0 ? nb0 : k === 1 ? nb1 : k === 2 ? nb2 : nb3;
        if (nb < 0) continue;
        const nt = grid.type[nb];
        if (isLiquid(nt)) wet = true;
        else if (nt === MAT.EMPTY) {
          if (out < 0 || nb === pref) out = nb;
        } else if (nt === MAT.PUMP && pipeSeen[nb] !== pipeStamp) {
          // One-way pipe: only follow cells drawn at or after the intake (draw order is in data)
          const od = (grid.data[nb] - grid.data[i]) & 255;
          if (od > 127 && od < 248) continue;
          pipeSeen[nb] = pipeStamp;
          pipePar[nb] = c;
          pipeQ[qt++] = nb;
        }
      }
    }
    if (qt > 1) {
      // Outlet = the leading face of the pipe: cells drawn last, releasing along the drawing direction
      let maxSc = -9999;
      for (let k = 0; k < qt; k++) {
        const c = pipeQ[k];
        let sc = (grid.data[c] - grid.data[i]) & 255;
        if (sc >= 248) sc -= 256;
        pipeScore[k] = sc;
        if (sc > maxSc) maxSc = sc;
      }
      let ex = 0, ey = 0, en = 0, px = 0, py = 0, pn = 0;
      for (let k = 0; k < qt; k++) {
        const c = pipeQ[k];
        const sc = pipeScore[k];
        if (sc >= maxSc - 1) { ex += c % w; ey += (c / w) | 0; en++; }
        else if (sc >= maxSc - 9 && sc <= maxSc - 4) { px += c % w; py += (c / w) | 0; pn++; }
      }
      if (en > 0 && pn > 0 && maxSc > 2) {
        const ddx = ex / en - px / pn;
        const ddy = ey / en - py / pn;
        const ax = Math.abs(ddx) >= Math.abs(ddy);
        const dirs = ax
          ? [ddx >= 0 ? 1 : -1, ddy >= 0 ? w : -w]
          : [ddy >= 0 ? w : -w, ddx >= 0 ? 1 : -1];
        for (let k = 0; k < qt && bestOut < 0; k++) {
          if (pipeScore[k] < maxSc - 2) continue;
          const c = pipeQ[k];
          const o = c + dirs[0];
          const wrap = Math.abs(dirs[0]) === 1 && ((o / w) | 0) !== ((c / w) | 0);
          if (!wrap && o >= 0 && o < n && grid.type[o] === MAT.EMPTY) bestOut = o;
        }
      }
    }
    if (qt === 1) {
      // lone pump cell: lift the liquid up its column
      let ty = y - 1;
      const limit = Math.max(0, y - 60);
      while (ty >= limit && isLiquid(grid.type[ty * w + x])) ty--;
      if (ty < limit || grid.type[ty * w + x] !== MAT.EMPTY) return true;
      bestOut = ty * w + x;
    }
    if (bestOut < 0 || bestOut === src) return true;
    grid.swapCells(src, bestOut);
    soundEvents.pump++;
    const ox = bestOut % w;
    const oy = (bestOut / w) | 0;
    const sx = src % w;
    const sy = (src / w) | 0;
    for (let oyy = -1; oyy <= 1; oyy++) {
      for (let oxx = -1; oxx <= 1; oxx++) {
        if (grid.inBounds(ox + oxx, oy + oyy)) grid.wakeCell(ox + oxx, oy + oyy);
        if (grid.inBounds(sx + oxx, sy + oyy)) grid.wakeCell(sx + oxx, sy + oyy);
      }
    }
    return true;
  }

  if (id === MAT.CONVEYOR_R || id === MAT.CONVEYOR_L) {
    if (disabled) return true;
    const dir = id === MAT.CONVEYOR_R ? 1 : -1;
    if (y > 0) {
      const above = i - w;
      if (isFluidOrPowder(grid.type[above])) {
        const destX = x + dir;
        if (grid.inBounds(destX, y - 1) && grid.type[(y - 1) * w + destX] === MAT.EMPTY) {
          grid.swapCells(above, (y - 1) * w + destX);
        }
      }
    }
    return true;
  }

  if (id === MAT.FILTER) {
    if (disabled) return true;
    if (y > 0 && y < h - 1) {
      // Only the top cell of the mesh acts; it passes material through any thickness of filter
      const above = i - w;
      const aid = grid.type[above];
      if (
        isLiquid(aid) ||
        aid === MAT.SAND ||
        aid === MAT.SALT ||
        aid === MAT.ASH ||
        aid === MAT.SAWDUST ||
        aid === MAT.RUST ||
        aid === MAT.SILICON ||
        aid === MAT.CONCRETE ||
        aid === MAT.GUNPOWDER ||
        aid === MAT.THERMITE
      ) {
        let below = i + w;
        while (below < w * h && grid.type[below] === MAT.FILTER) below += w;
        if (below < w * h && grid.type[below] === MAT.EMPTY) {
          const by = (below / w) | 0;
          grid.wakeCell(x, y);
          grid.wakeCell(x, y - 1);
          grid.swapCells(above, below);
          grid.wakeCell(x, by);
        }
      }
    }
    return true;
  }

  if (id === MAT.PORTAL_A || id === MAT.PORTAL_B) {
    if (disabled) return true;
    const targets = id === MAT.PORTAL_A ? grid.portalBCells : grid.portalACells;
    const targetCount = id === MAT.PORTAL_A ? grid.portalBCount : grid.portalACount;
    if (targetCount > 0) {
      for (let d = 0; d < 4; d++) {
        const nx = x + DX4[d];
        const ny = y + DY4[d];
        if (!grid.inBounds(nx, ny)) continue;
        const ni = ny * w + nx;
        const nid = grid.type[ni];
        if (isFluidOrPowder(nid) || isGas(nid)) {
          const targetCell = targets[rng.nextInt(targetCount)];
          const tx = targetCell % w;
          const ty = (targetCell / w) | 0;
          // Exit on the first free side of the target portal: below, above, then left/right
          let moved = false;
          for (let k = 0; k < 4 && !moved; k++) {
            const ex = tx + (k === 2 ? 1 : k === 3 ? -1 : 0);
            const ey = ty + (k === 0 ? 1 : k === 1 ? -1 : 0);
            if (!grid.inBounds(ex, ey)) continue;
            const di = ey * w + ex;
            if (grid.type[di] === MAT.EMPTY) {
              grid.swapCells(ni, di);
              moved = true;
            }
          }
          if (moved) break;
        }
      }
    }
    return true;
  }

  if (id === MAT.MIMIC) {
    for (let d = 0; d < 4; d++) {
      const nx = x + DX4[d];
      const ny = y + DY4[d];
      if (!grid.inBounds(nx, ny)) continue;
      const nid = grid.type[ny * w + nx];
      if (nid !== MAT.EMPTY && nid !== MAT.MIMIC && nid !== MAT.INDESTRUCTIBLE) {
        grid.setCell(x, y, nid, rng);
        break;
      }
    }
    return true;
  }

  if (id === MAT.VIRUS) {
    grid.wakeCell(x, y);
    if (grid.heat[i] > HEAT_380C_Q) {
      grid.setCell(x, y, MAT.ASH, rng);
      return true;
    }
    if (rng.chance(0.08)) {
      const d = rng.nextInt(4);
      const nx = x + DX4[d];
      const ny = y + DY4[d];
      if (grid.inBounds(nx, ny)) {
        const ni = ny * w + nx;
        const nid = grid.type[ni];
        if (
          nid !== MAT.EMPTY &&
          nid !== MAT.VIRUS &&
          nid !== MAT.INDESTRUCTIBLE &&
          nid !== MAT.FIRE &&
          nid !== MAT.BLUE_FIRE &&
          nid !== MAT.LAVA
        ) {
          grid.setCell(nx, ny, MAT.VIRUS, rng);
        }
      }
    }
    return true;
  }

  // ===== ACTIVE BURNING (MAGNESIUM, THERMITE, FUSE, WICK, COAL) =====
  if (
    grid.data[i] > 0 &&
    (id === MAT.MAGNESIUM ||
      id === MAT.THERMITE ||
      id === MAT.FUSE ||
      id === MAT.WICK ||
      id === MAT.COAL ||
      SLOW_BURN_LIFE[id] !== undefined)
  ) {
    grid.wakeCell(x, y);
    grid.data[i]--;
    const burnHeatQ =
      id === MAT.THERMITE ? HEAT_2400C_Q : id === MAT.MAGNESIUM ? HEAT_2250C_Q : HEAT_650C_Q;
    const burnTempC = id === MAT.THERMITE ? 2400 : id === MAT.MAGNESIUM ? 2250 : 650;
    grid.heat[i] = burnHeatQ;

    const fuelFlame = SLOW_BURN_LIFE[id] !== undefined ? 0.22 : 0.45;
    if (y > 0 && grid.type[i - w] === MAT.EMPTY && rng.chance(fuelFlame)) {
      grid.setCell(
        x,
        y - 1,
        id === MAT.MAGNESIUM || id === MAT.THERMITE ? MAT.BLUE_FIRE : MAT.FIRE,
        rng,
        burnTempC
      );
    }
    if (hooks.spawnSpark && (id === MAT.MAGNESIUM || id === MAT.THERMITE) && rng.chance(0.22)) {
      hooks.spawnSpark(
        x,
        y,
        (rng.nextFloat() - 0.5) * 2.4,
        -0.4 - rng.nextFloat() * 1.8,
        12 + rng.nextInt(12),
        0.95,
        0.9,
        1.0
      );
    } else if (hooks.spawnEmber && rng.chance(0.08)) {
      hooks.spawnEmber(
        x,
        y,
        (rng.nextFloat() - 0.5) * 0.5,
        -0.35 - rng.nextFloat() * 0.5,
        28 + rng.nextInt(16),
        1.0,
        0.55,
        0.15
      );
    }

    if (id === MAT.WICK && grid.data[i] < 40) {
      for (let d = 0; d < 4; d++) {
        const nx = x + DX4_ACID[d];
        const ny = y + DY4_ACID[d];
        if (grid.inBounds(nx, ny)) {
          const ni = ny * w + nx;
          const nid = grid.type[ni];
          if (nid === MAT.WAX || nid === MAT.LIQUID_WAX || nid === MAT.PARAFFIN) {
            grid.data[i] = Math.min(255, grid.data[i] + 180);
            if (rng.chance(0.35)) {
              grid.eraseCell(nx, ny);
            }
            break;
          }
        }
      }
    }

    if (id === MAT.THERMITE && y < h - 1) {
      const below = i + w;
      const bid = grid.type[below];
      if (bid !== MAT.EMPTY && bid !== MAT.INDESTRUCTIBLE && bid !== MAT.THERMITE && bid !== MAT.AEROGEL) {
        grid.heat[below] = HEAT_2300C_Q;
        grid.wakeCell(x, y + 1);
        if (rng.chance(0.16)) {
          grid.setCell(x, y + 1, MAT.MOLTEN_METAL, rng, 1900);
          grid.heat[below] = HEAT_1900C_Q;
        }
      }
    }

    for (let d = 0; d < 4; d++) {
      const nx = x + DX4[d];
      const ny = y + DY4[d];
      if (grid.inBounds(nx, ny)) {
        const ni = ny * w + nx;
        // living wood is full of sap: flames creep through it far more slowly than through timber
        const chainP = id === MAT.TREE ? 0.008 : SLOW_BURN_LIFE[id] !== undefined ? 0.03 : 0.25;
        if (grid.type[ni] === id && grid.data[ni] === 0 && rng.chance(chainP)) {
          grid.data[ni] =
            SLOW_BURN_LIFE[id] ?? (id === MAT.THERMITE ? 100 : id === MAT.MAGNESIUM ? 80 : 40);
          grid.wakeCell(nx, ny);
        }
      }
    }

    if (grid.data[i] === 0) {
      // Burned-out fuel leaves its combustion products
      const residue = combustionResidue(id, rng);
      if (residue === MAT.EMPTY) grid.eraseCell(x, y);
      else grid.setCell(x, y, residue, rng, residue === MAT.STEAM ? 130 : 300);
      if (residue !== MAT.EMPTY && residue !== MAT.STEAM) grid.heat[i] = HEAT_300C_Q;
      grid.heat[i] = HEAT_300C_Q;
      return true;
    }
  }

  // ===== FIRE, BLUE FIRE, SMOKE LIFESPAN =====
  if (id === MAT.FIRE || id === MAT.BLUE_FIRE || id === MAT.SMOKE) {
    grid.wakeCell(x, y);
    if (id !== MAT.SMOKE && hooks.spawnEmber && rng.chance(0.05)) {
      const isBlue = id === MAT.BLUE_FIRE;
      hooks.spawnEmber(
        x,
        y,
        (rng.nextFloat() - 0.5) * 0.35,
        -0.3 - rng.nextFloat() * 0.55,
        24 + rng.nextInt(20),
        isBlue ? 0.55 : 1.0,
        isBlue ? 0.85 : 0.48,
        isBlue ? 1.0 : 0.12
      );
    }
    if (id !== MAT.SMOKE) {
      // A flame needs oxygen: nitrogen gas around it smothers it quickly
      let n2 = 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX4[d];
        const ny = y + DY4[d];
        if (grid.inBounds(nx, ny) && grid.type[ny * w + nx] === MAT.NITROGEN_GAS) n2++;
      }
      if (n2 >= 2) grid.data[i] = grid.data[i] > 4 ? grid.data[i] - 4 : 1;
      // petrol gives off vapour: a flame that so much as touches it takes hold
      for (let d = 0; d < 4; d++) {
        const nx = x + DX4[d];
        const ny = y + DY4[d];
        if (grid.inBounds(nx, ny) && grid.type[ny * w + nx] === MAT.PETROL && rng.chance(0.2)) grid.setCell(nx, ny, MAT.BLUE_FIRE, rng, 700);
      }
    }
    if (grid.data[i] <= 1) {
      if (id === MAT.FIRE && rng.chance(0.15)) {
        grid.type[i] = MAT.SMOKE;
        grid.data[i] = 45;
      } else {
        grid.eraseCell(x, y);
      }
      return true;
    }
    grid.data[i]--;
  }

  // ===== LIQUID MIXING =====
  // Water-like liquids mix with each other and so do hydrocarbons, but the two families
  // never mix (oil floats on water, mercury and molten metals stay in their own layers).
  {
    const fam = LIQ_FAMILY[id];
    if (fam !== 0 && rng.chance(0.3)) {
      const d = rng.nextInt(4);
      const nx = x + DX4[d];
      const ny = y + DY4[d];
      if (grid.inBounds(nx, ny)) {
        const ni = ny * w + nx;
        const nid = grid.type[ni];
        if (nid !== id && LIQ_FAMILY[nid] === fam) {
          // Stirring: interfaces blur, gravity keeps pulling the denser one back down
          if (rng.chance(0.16)) grid.swapCellsXY(x, y, i, nx, ny, ni);
          grid.wakeCell(x, y);
          grid.wakeCell(nx, ny);
        }
      }
    }
    // Water poured onto a mass of concentrated acid flashes to steam and spits acid out.
    // Acid going into plenty of water stays calm, because the water soaks up the heat.
    if (id === MAT.ACID && splashOnWaterAdded(grid, rng, x, y)) return true;
    // Acid and water are miscible: they stir into each other across their boundary, and acid that
    // finds itself in mostly water becomes warm dilute solution. A little water cannot do that.
    if (id === MAT.ACID && mixAcid(grid, rng, x, y, i)) return true;
  }

  // ===== ACID CORROSION =====
  if (id === MAT.ACID) {
    for (let d = 0; d < 4; d++) {
      const nx = x + DX4_ACID[d];
      const ny = y + DY4_ACID[d];
      if (!grid.inBounds(nx, ny)) continue;
      const ni = ny * w + nx;
      const nid = grid.type[ni];
      if (nid === MAT.EMPTY || nid === MAT.ACID) continue;
      // Acid mixes with other liquids and gases instead of dissolving them away
      if (MAT_STATE[nid] === STATE_LIQUID || MAT_STATE[nid] === STATE_GAS) continue;
      if ((MAT_FLAGS[nid] & MFLAG_ACID_RESISTANT) === 0 && nid !== MAT.INDESTRUCTIBLE) {
        if (rng.chance(0.08)) {
          if (rng.chance(0.35)) {
            grid.setCell(nx, ny, MAT.SMOKE, rng, 45);
          } else {
            grid.eraseCell(nx, ny);
          }
          grid.heat[ni] = HEAT_45C_Q;
          if (rng.chance(0.45)) {
            grid.eraseCell(x, y);
            return true;
          }
          break;
        } else {
          grid.wakeCell(x, y);
        }
      }
    }
  }

  // ===== NANOBOTS =====
  if (id === MAT.NANOBOTS) {
    for (let d = 0; d < 4; d++) {
      const nx = x + DX4_ACID[d];
      const ny = y + DY4_ACID[d];
      if (!grid.inBounds(nx, ny)) continue;
      const ni = ny * w + nx;
      const nid = grid.type[ni];
      if (nid === MAT.METAL || nid === MAT.COPPER || nid === MAT.WIRE) {
        grid.wakeCell(x, y);
        if (rng.chance(0.14)) {
          grid.setCell(nx, ny, MAT.NANOBOTS, rng);
          break;
        }
      }
    }
  }

  // ===== CONCRETE CURING, SALT DISSOLVING, RUSTING, GOO =====
  if (id === MAT.CONCRETE) {
    for (let d = 0; d < 4; d++) {
      const nx = x + DX4_ACID[d];
      const ny = y + DY4_ACID[d];
      if (grid.inBounds(nx, ny) && grid.type[ny * w + nx] === MAT.WATER) {
        grid.type[i] = MAT.CONCRETE_SOLID;
        grid.wakeCell(x, y);
        return true;
      }
    }
  } else if (id === MAT.SALT) {
    for (let d = 0; d < 4; d++) {
      const nx = x + DX4_ACID[d];
      const ny = y + DY4_ACID[d];
      if (grid.inBounds(nx, ny)) {
        const ni = ny * w + nx;
        if (grid.type[ni] === MAT.WATER) {
          grid.type[ni] = MAT.SALT_WATER;
          grid.eraseCell(x, y);
          grid.wakeCell(nx, ny);
          return true;
        }
        // salt lowers the melting point: ice and snow beside it turn to brine
        if ((grid.type[ni] === MAT.ICE || grid.type[ni] === MAT.SNOW) && rng.chance(0.01)) {
          grid.setCell(nx, ny, MAT.SALT_WATER, rng, -5);
          if (rng.chance(0.5)) grid.eraseCell(x, y);
          else grid.wakeCell(x, y);
          return true;
        }
        if (grid.type[ni] === MAT.ICE || grid.type[ni] === MAT.SNOW) grid.wakeCell(x, y);
      }
    }
  } else if (id === MAT.METAL) {
    // (drawn for every metal cell, wet or dry, so the random stream does not depend on the brine)
    const pits = rng.chance(0.002);
    for (let d = 0; d < 4; d++) {
      const nx = x + DX4_RUST[d];
      const ny = y + DY4_RUST[d];
      if (!grid.inBounds(nx, ny) || grid.type[ny * w + nx] !== MAT.SALT_WATER) continue;
      // iron standing in brine is always at work, however still the water is
      grid.wakeCell(x, y);
      if (pits) grid.type[i] = MAT.RUST;
      break;
    }
  } else if (id === MAT.GOO) {
    if (y < h - 1 && grid.type[i + w] !== MAT.EMPTY && grid.type[i + w] !== MAT.GOO) {
      const target = grid.getTapMat(i);
      grid.setCell(x, y, target > 0 ? target : MAT.WALL, rng);
      return true;
    }
  }

  // ===== PLANTS & ECOLOGY =====
  if (id === MAT.SOIL) {
    for (let d = 0; d < 4; d++) {
      const nx = x + DX4[d];
      const ny = y + DY4[d];
      if (grid.inBounds(nx, ny)) {
        const ni = ny * w + nx;
        if (grid.type[ni] === MAT.WATER) {
          // the soil drinks the water: one cell of water per cell of soil
          grid.type[i] = MAT.WET_SOIL;
          grid.eraseCell(nx, ny);
          grid.wakeCell(x, y);
          break;
        }
      }
    }
  } else if (id === MAT.WET_SOIL) {
    // Water standing on wet soil soaks through it into the first dry cell underneath, so the
    // wet layer grows downward as one solid front instead of speckles
    if (y > 0 && y < h - 1 && grid.type[i - w] === MAT.WATER) {
      // Fill the shallowest dry spot among nearby columns, which keeps the front level
      let bestK = 99;
      let bestX = -1;
      for (let dx = -3; dx <= 3; dx++) {
        const cx = x + dx;
        if (cx < 0 || cx >= w) continue;
        for (let k = 0; k <= 60 && y + k < h && k < bestK; k++) {
          const t = grid.type[(y + k) * w + cx];
          if (t === MAT.SOIL) {
            bestK = k;
            bestX = cx;
            break;
          }
          if (t !== MAT.WET_SOIL && k > 0) break;
        }
      }
      if (bestX >= 0) {
        grid.wakeCell(x, y);
        if (rng.chance(0.12)) {
          grid.type[(y + bestK) * w + bestX] = MAT.WET_SOIL;
          grid.eraseCell(x, y - 1);
          grid.wakeCell(bestX, y + bestK);
        }
      }
    }
  } else if (id === MAT.SEED) {
    // grid.data holds the species: 0 = mixed, 1 grass, 2 flower, 3 bamboo, 4 vine, 5 moss, 6 tree, 7 wheat
    const species = grid.data[i];
    if (species === 4 || species === 5) {
      for (let d = 0; d < 4; d++) {
        const nx = x + DX4[d];
        const ny = y + DY4[d];
        if (!grid.inBounds(nx, ny)) continue;
        const sid = grid.type[ny * w + nx];
        const okMoss = sid === MAT.STONE || sid === MAT.WALL || sid === MAT.WOOD || sid === MAT.CONCRETE_SOLID;
        const okVine = isVineSupport(sid);
        if (species === 5 ? okMoss : okVine) grid.wakeCell(x, y);
        if ((species === 5 ? okMoss : okVine) && rng.chance(0.2)) {
          grid.setCell(x, y, species === 5 ? MAT.MOSS : MAT.VINE, rng);
          grid.wakeCell(x, y);
          return true;
        }
      }
    } else if (y < h - 1) {
      const below = grid.type[i + w];
      if (below === MAT.WET_SOIL) {
        let plant: number;
        if (species === 1) plant = MAT.GRASS;
        else if (species === 2) plant = MAT.FLOWER;
        else if (species === 3) plant = MAT.BAMBOO;
        else if (species === 6) plant = MAT.TREE;
        else if (species === 7) plant = MAT.WHEAT;
        else {
          const r = rng.nextFloat();
          plant = r < 0.55 ? MAT.GRASS : r < 0.8 ? MAT.FLOWER : MAT.BAMBOO;
        }
        grid.setCell(x, y, plant, rng);
        grid.seed[i] = PART.STEM;
        grid.wakeCell(x, y);
        return true;
      }
    }
  } else if (id === MAT.GRASS || id === MAT.BAMBOO || id === MAT.FLOWER || id === MAT.TREE || id === MAT.WHEAT) {
    if (dieIfSmothered(grid, rng, x, y)) return true;
    const ornament = isOrnament(grid.seed[i]);
    // leaves that have lost their tree wither away instead of piling up
    if (ornament && id === MAT.TREE && !trunkUnder(grid, x, y)) {
      grid.wakeCell(x, y);
      if (rng.chance(0.03)) {
        grid.setCell(x, y, MAT.EMPTY, rng);
        return true;
      }
    }
    // A plant cannot hang in the air: with nothing under it, it falls
    if (y < h - 1 && grid.type[i + w] === MAT.EMPTY && !(ornament && ornamentHeld(grid, x, y, id))) {
      grid.swapCells(i, i + w);
      grid.wakeCell(x, y + 1);
      if (y > 0) grid.wakeCell(x, y - 1);
      return true;
    }
    if (ornament) return true;
    const maxH = plantHeight(id, x);
    if (rng.chance(0.014) && y > 2) {
      let stemBelow = 0;
      for (let k = 1; k <= maxH; k++) {
        if (y + k < h && grid.type[(y + k) * w + x] === id) stemBelow++;
        else break;
      }
      const rootY = y + stemBelow + 1;
      // plants need water: they only grow out of wet soil
      const onSoil = rootY < h && grid.type[rootY * w + x] === MAT.WET_SOIL;
      // a tree grows back up through what is left of its own crown
      const open = grid.type[i - w] === MAT.EMPTY || (id === MAT.TREE && grid.type[i - w] === id && isOrnament(grid.seed[i - w]));
      if (onSoil && stemBelow < maxH && open) {
        grid.setCell(x, y - 1, id, rng);
        growPart(grid, rng, id, x, y - 1, stemBelow + 1);
      }
    }
    // the tip of a young plant keeps being simulated until it reaches full height
    if (y > 2 && (grid.type[i - w] === MAT.EMPTY || (id === MAT.TREE && isOrnament(grid.seed[i - w])))) {
      const top = maxH;
      let below = 0;
      while (below <= top && y + below + 1 < h && grid.type[i + (below + 1) * w] === id) below++;
      const root = y + below + 1 < h ? grid.type[i + (below + 1) * w] : MAT.EMPTY;
      if (below < top && root === MAT.WET_SOIL) grid.wakeCell(x, y);
    }
    return true;
  } else if (id === MAT.VINE) {
    if (dieIfSmothered(grid, rng, x, y)) return true;
    // stems branch thinly so the plant stays open, not a solid rim (data is the burn timer: leave it)
    const vinesAround = (cx: number, cy: number): number => {
      let n = 0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          if ((ox || oy) && grid.inBounds(cx + ox, cy + oy) && grid.type[(cy + oy) * w + cx + ox] === MAT.VINE) n++;
        }
      }
      return n;
    };
    const clings = (cx: number, cy: number): boolean => {
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          if (grid.inBounds(cx + ox, cy + oy) && isVineSupport(grid.type[(cy + oy) * w + cx + ox])) return true;
        }
      }
      return false;
    };
    const stemTo = (nx: number, ny: number): boolean => {
      if (!grid.inBounds(nx, ny) || grid.type[ny * w + nx] !== MAT.EMPTY || vinesAround(nx, ny) > 2) return false;
      if (clings(nx, ny)) {
        // over bare ground ivy only makes a short mat; walls and timber it covers freely
        let firm = false;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            if (!grid.inBounds(nx + ox, ny + oy)) continue;
            const s = grid.type[(ny + oy) * w + nx + ox];
            if (s !== MAT.SOIL && s !== MAT.WET_SOIL && isVineSupport(s)) firm = true;
          }
        }
        if (firm) return true;
        let mat = 0;
        for (let ox = -8; ox <= 8; ox++) if (grid.inBounds(nx + ox, ny) && grid.type[ny * w + nx + ox] === MAT.VINE) mat++;
        return mat < 6;
      }
      // a loose tip may trail a few cells downward
      if (nx !== x || ny !== y + 1) return false;
      let hanging = 0;
      while (hanging < 6 && ny - 1 - hanging >= 0 && !clings(nx, ny - 1 - hanging) && grid.type[(ny - 1 - hanging) * w + nx] === MAT.VINE) hanging++;
      return hanging < 5;
    };
    let room = false;
    for (let oy = -1; oy <= 1 && !room; oy++) for (let ox = -1; ox <= 1 && !room; ox++) room = stemTo(x + ox, y + oy);
    if (room) {
      grid.wakeCell(x, y);
      if (rng.chance(0.08)) {
        const nx = x + rng.nextInt(3) - 1;
        // climbing is favoured over creeping down
        const ny = y + (rng.chance(0.5) ? -1 : rng.nextInt(3) - 1);
        if (stemTo(nx, ny)) {
          grid.setCell(nx, ny, MAT.VINE, rng);
          // sprout a leaf on the open side of the new stem now and then
          const side = rng.chance(0.5) ? 1 : -1;
          for (const dx of [side, -side]) {
            const lx = nx + dx;
            if (rng.chance(0.6) && grid.inBounds(lx, ny) && grid.type[ny * w + lx] === MAT.EMPTY && vinesAround(lx, ny) <= 3) {
              grid.setCell(lx, ny, MAT.VINE, rng);
              break;
            }
          }
        }
      }
    }
    return true;
  } else if (id === MAT.MOSS) {
    if (dieIfSmothered(grid, rng, x, y)) return true;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX4[d];
      const ny = y + DY4[d];
      if (!grid.inBounds(nx, ny) || grid.type[ny * w + nx] !== MAT.EMPTY) continue;
      let damp = false;
      for (let k = 0; k < 4; k++) {
        if (!grid.inBounds(nx + DX4[k], ny + DY4[k])) continue;
        const sid = grid.type[(ny + DY4[k]) * w + nx + DX4[k]];
        if (sid === MAT.STONE || sid === MAT.WALL || sid === MAT.WOOD) damp = true;
      }
      if (damp) grid.wakeCell(x, y);
    }
    if (rng.chance(0.012)) {
      const d = rng.nextInt(4);
      const nx = x + DX4[d];
      const ny = y + DY4[d];
      if (grid.inBounds(nx, ny) && grid.type[ny * w + nx] === MAT.EMPTY) {
        for (let sd = 1; sd < 4; sd++) {
          const sx = nx + DX4_ACID[sd - 1];
          const sy = ny + DY4_ACID[sd - 1];
          if (grid.inBounds(sx, sy)) {
            const sid = grid.type[sy * w + sx];
            if (sid === MAT.STONE || sid === MAT.WALL || sid === MAT.WOOD) {
              grid.setCell(nx, ny, MAT.MOSS, rng);
              break;
            }
          }
        }
      }
    }
    return true;
  } else if (id === MAT.ALGAE) {
    if (rng.chance(0.025)) {
      const d = rng.nextInt(4);
      const nx = x + DX4[d];
      const ny = y + DY4[d];
      if (grid.inBounds(nx, ny) && grid.type[ny * w + nx] === MAT.WATER) {
        grid.setCell(nx, ny, MAT.ALGAE, rng);
      }
    }
  } else if (id === MAT.LOTUS) {
    if (y > 1 && grid.type[i - w] === MAT.WATER) {
      grid.swapCells(i, i - w);
      return true;
    } else if (y > 1 && grid.type[i - w] === MAT.EMPTY && y < h - 1 && grid.type[i + w] === MAT.WATER) {
      grid.type[i] = MAT.LILYPAD;
      if (x > 1 && grid.type[i - 1] === MAT.WATER) grid.type[i - 1] = MAT.LILYPAD;
      if (x < w - 2 && grid.type[i + 1] === MAT.WATER) grid.type[i + 1] = MAT.LILYPAD;
      grid.setCell(x, y - 1, MAT.LOTUS_FLOWER, rng);
      grid.wakeCell(x, y);
      return true;
    }
  } else if (id === MAT.TERMITE) {
    grid.wakeCell(x, y);
    const tc = heatQToCelsius(grid.heat[i]);
    if (tc > 65 || tc < -5) {
      grid.type[i] = MAT.ASH;
      return true;
    }
    for (let d = 0; d < 4; d++) {
      const nx = x + DX4[d];
      const ny = y + DY4[d];
      if (grid.inBounds(nx, ny)) {
        const ni = ny * w + nx;
        const nid = grid.type[ni];
        if (nid === MAT.ACID || nid === MAT.MERCURY || nid === MAT.LAVA || nid === MAT.FIRE) {
          grid.eraseCell(x, y);
          return true;
        }
        if (nid === MAT.WOOD && rng.chance(0.25)) {
          grid.setCell(nx, ny, rng.chance(0.18) ? MAT.TERMITE : MAT.EMPTY, rng);
          break;
        }
      }
    }
    // Termites cannot fly: with nothing to hold on to they fall
    const holds = (cx: number, cy: number): boolean => {
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          if ((ox === 0 && oy === 0) || !grid.inBounds(cx + ox, cy + oy)) continue;
          const t = grid.type[(cy + oy) * w + cx + ox];
          if (t !== MAT.EMPTY && t !== MAT.TERMITE && (MAT_STATE[t] === STATE_SOLID || MAT_STATE[t] === STATE_POWDER)) return true;
        }
      }
      return false;
    };
    const under = y + 1 < grid.height ? grid.type[i + w] : MAT.WALL;
    if (!holds(x, y)) {
      if (under === MAT.EMPTY) {
        grid.swapCells(i, i + w);
        return true;
      }
      // Nothing but each other to stand on: insects do not stack into towers. They tumble off the
      // sides, or walk across the others until they find a way down to real ground.
      const first = rng.nextInt(2) === 0 ? -1 : 1;
      for (const s of [first, -first]) {
        if (x + s < 0 || x + s >= w || grid.type[i + s] !== MAT.EMPTY) continue;
        if (y + 1 < h && grid.type[i + w + s] === MAT.EMPTY) {
          grid.swapCells(i, i + w + s);
          return true;
        }
        if (under === MAT.TERMITE) {
          grid.swapCells(i, i + s);
          return true;
        }
      }
    }
    const ox = rng.nextInt(3) - 1;
    const oy = rng.nextInt(3) - 1;
    if (grid.inBounds(x + ox, y + oy)) {
      const ni = (y + oy) * w + (x + ox);
      // crawl only along surfaces (ground, walls, wood)
      if (grid.type[ni] === MAT.EMPTY && holds(x + ox, y + oy)) {
        grid.swapCells(i, ni);
        return true;
      }
    }
  } else if (id === MAT.FROGSPAWN) {
    grid.wakeCell(x, y);
    if (rng.chance(0.008)) {
      grid.type[i] = MAT.TADPOLE;
      grid.data[i] = 0;
      return true;
    }
  } else if (id === MAT.TADPOLE) {
    grid.wakeCell(x, y);
    const d = rng.nextInt(4);
    const nx = x + DX4[d];
    const ny = y + DY4[d];
    if (grid.inBounds(nx, ny)) {
      const ni = ny * w + nx;
      if (grid.type[ni] === MAT.ALGAE) {
        grid.type[ni] = MAT.WATER;
        grid.wakeCell(nx, ny);
        grid.data[i]++;
        if (grid.data[i] >= 3) {
          grid.type[i] = MAT.WATER;
          grid.data[i] = 0;
          hooks.spawnEntity('frog', x, Math.max(1, y - 1));
          return true;
        }
      } else if (grid.type[ni] === MAT.WATER) {
        grid.swapCells(i, ni);
        return true;
      }
    }
  }

  return false;
}

/** Chunk-aware Conway's Game of Life pass (B3/S23) skipping sleeping 32x32 chunks. */
export function stepGameOfLife(grid: Grid): void {
  const w = grid.width;
  const h = grid.height;
  const chunksX = grid.chunksX;
  const chunksY = grid.chunksY;

  for (let cy = 0; cy < chunksY; cy++) {
    const y0 = Math.max(1, cy << CHUNK_SHIFT);
    const y1 = Math.min(h - 1, (cy << CHUNK_SHIFT) + CHUNK_SIZE);
    for (let cx = 0; cx < chunksX; cx++) {
      if (!grid.isChunkAwake(cx, cy)) continue;
      const x0 = Math.max(1, cx << CHUNK_SHIFT);
      const x1 = Math.min(w - 1, (cx << CHUNK_SHIFT) + CHUNK_SIZE);

      for (let y = y0; y < y1; y++) {
        const row = y * w;
        for (let x = x0; x < x1; x++) {
          const i = row + x;
          const cur = grid.type[i];
          if (cur !== MAT.EMPTY && cur !== MAT.GOL) {
            grid.golScratch[i] = 0;
            continue;
          }

          let n = 0;
          if (grid.type[i - w - 1] === MAT.GOL) n++;
          if (grid.type[i - w] === MAT.GOL) n++;
          if (grid.type[i - w + 1] === MAT.GOL) n++;
          if (grid.type[i - 1] === MAT.GOL) n++;
          if (grid.type[i + 1] === MAT.GOL) n++;
          if (grid.type[i + w - 1] === MAT.GOL) n++;
          if (grid.type[i + w] === MAT.GOL) n++;
          if (grid.type[i + w + 1] === MAT.GOL) n++;

          if (cur === MAT.GOL) {
            grid.golScratch[i] = n === 2 || n === 3 ? 1 : 2;
          } else {
            grid.golScratch[i] = n === 3 ? 3 : 0;
          }
        }
      }
    }
  }

  for (let cy = 0; cy < chunksY; cy++) {
    const y0 = Math.max(1, cy << CHUNK_SHIFT);
    const y1 = Math.min(h - 1, (cy << CHUNK_SHIFT) + CHUNK_SIZE);
    for (let cx = 0; cx < chunksX; cx++) {
      if (!grid.isChunkAwake(cx, cy)) continue;
      const x0 = Math.max(1, cx << CHUNK_SHIFT);
      const x1 = Math.min(w - 1, (cx << CHUNK_SHIFT) + CHUNK_SIZE);

      for (let y = y0; y < y1; y++) {
        const row = y * w;
        for (let x = x0; x < x1; x++) {
          const i = row + x;
          const s = grid.golScratch[i];
          if (s === 2) {
            grid.type[i] = MAT.EMPTY;
            grid.wakeCell(x, y);
          } else if (s === 3) {
            grid.type[i] = MAT.GOL;
            grid.wakeCell(x, y);
          }
          grid.golScratch[i] = 0;
        }
      }
    }
  }
}
