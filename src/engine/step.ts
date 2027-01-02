import { settleTrees } from './plantShape';
import { climate, lightningStrike, precipitate, strikeAt, weatherMode } from './weather';
import { Entity, MAT, MatId } from '../types/sandbox';
import { ElectronicHooks, ElectronicsSolver } from './electronics';
import { Grid } from './grid';
import { stepBodyEntity } from './bodies';
import { villageStep } from './humanFamily';
import {
  HEAT_Q_TO_C,
  IGNITE_EMBER,
  IGNITE_EXPLODE,
  IGNITE_FLAME,
  MAT_ACTIVE_HEAT_Q,
  MAT_BOIL_ALT_INTO,
  MAT_BOIL_ALT_PROB,
  MAT_BOIL_HEAT_Q,
  MAT_BOIL_INTO,
  MAT_BOIL_PROB,
  MAT_CONDUCT_HEAT,
  MAT_CRITICAL_HEAT_C,
  MAT_CRITICAL_HEAT_Q,
  MAT_CRITICAL_PROB,
  MAT_CRITICAL_RADIUS,
  MAT_DENSITY,
  MAT_DISPERSION,
  MAT_EXPLODE_HEAT_C,
  MAT_EXPLODE_RADIUS,
  MAT_FLAGS,
  MAT_FREEZE_HEAT_Q,
  MAT_FREEZE_INTO,
  MAT_FREEZE_PROB,
  MAT_HAS_BOIL,
  MAT_HAS_FREEZE,
  MAT_HAS_IGNITE,
  MAT_HAS_MELT,
  MAT_IGNITE_HEAT_MIN_Q,
  MAT_IGNITE_HEAT_Q,
  MAT_IGNITE_INTO,
  MAT_IGNITE_LIFE,
  MAT_IGNITE_MODE,
  MAT_IGNITE_PROB,
  MAT_IS_AIR_OR_GAS,
  MAT_MELT_HEAT_Q,
  MAT_MELT_INTO,
  MAT_MELT_PROB,
  MAT_SELF_HEAT_RATE,
  MAT_STATE,
  MAT_STICKINESS,
  MAT_SUSTAIN_HEAT_Q,
  MAT_THERM_COLD_TRIG_Q,
  MAT_THERM_HOT_TRIG_Q,
  MAT_VISCOSITY,
  MFLAG_SPECIAL_REACT,
  MFLAG_THERMAL_SOURCE,
  MAT_HEAT_CAP,
  STATE_GAS,
  STATE_LIQUID,
  STATE_POWDER,
  STATE_SOLID,
  heatQToCelsius,
} from './materialsTable';
import { ReactionHooks, combustionResidue, explodeGrid, processSpecialReaction, stepGameOfLife } from './reactions';
import { XorShift32 } from './rng';
import {
  AIR_AMBIENT_COOL_COEFF,
  AIR_CONDUCT_HEAT,
  CELL_FLAG_DISABLED,
  CELL_FLAG_UPDATED,
  CELL_FLAG_VEL_MASK,
  CELL_FLAG_VEL_SHIFT,
  CHUNK_MASK,
  CHUNK_SHIFT,
  CHUNK_SIZE,
  CHUNK_SLEEP_TICKS,
  ENTITY_MAX_SPEED,
  FALL_ACCEL_CHANCE,
  GOL_CADENCE_TICKS,
  GRAVITY_ACCEL_ENTITY,
  HEAT_CRYO_MAX_Q,
  HEAT_HIGH_BASE_C,
  HEAT_HIGH_MIN_Q,
  HEAT_HIGH_STEP_C,
  HEAT_LINEAR_MAX_Q,
  HEAT_LINEAR_MIN_Q,
  HEAT_LINEAR_OFFSET,
  HEAT_MAX_C,
  HEAT_MIN_C,
  MAX_FALL_SPEED,
  POWDER_DRY_TUMBLE_CHANCE,
  POWDER_STICK_RESIST_1,
  POWDER_STICK_RESIST_2,
  PRESSURE_BATCH_SWAPS,
  PRESSURE_BFS_MAX_CELLS,
  PRESSURE_MAX_CHECKS_PER_TICK,
  THERMAL_BORDER_LOSS_MULT,
  THERMAL_DIFFUSION_GAIN,
  THERMAL_MIN_CONDUCT,
  TRANSITION_OVERHEAT_SCALE_C,
  URANIUM_FISSION_HEAT_C_PER_TICK,
  URANIUM_CRITICAL_MASS_MIN,
  URANIUM_CRITICAL_MASS_FULL,
} from './tuning';

function heatStepSizeC(q: number): number {
  if (q <= HEAT_CRYO_MAX_Q) return 10;
  if (q <= HEAT_LINEAR_MAX_Q) return 1;
  return HEAT_HIGH_STEP_C;
}

export interface StepHooks extends ReactionHooks, ElectronicHooks {
  toggleSwitchAt: (cx: number, cy: number, radius: number) => void;
}

const DRY_TUMBLE_SEED_MAX = Math.floor(POWDER_DRY_TUMBLE_CHANCE * 255);
const STICK_1_SEED_MAX = Math.floor(POWDER_STICK_RESIST_1 * 255);
const STICK_2_SEED_MAX = Math.floor(POWDER_STICK_RESIST_2 * 255);

// Tick-constant grid dimensions and gravity basis (set once per stepCells tick)
let stepW = 0;
let stepH = 0;
let stepGx = 0;
let stepGy = 1;
let stepPx = 1;
let stepPy = 0;
let stepTick = 0;

const isStanding = (id: number): boolean =>
  id === MAT.TREE || id === MAT.WHEAT || id === MAT.BAMBOO || id === MAT.FLOWER || id === MAT.GRASS;

/** How much growth water can get through in one go: down through a crown, or across a trunk. */
const SEEP_DOWN = 24;
const SEEP_ACROSS = 6;

/**
 * Plants stand in this flat world as single sheets of cells, which would otherwise dam water into
 * columns. A liquid held up by them moves to the first open cell beyond, below before beside.
 */
function seepPastPlants(
  grid: Grid, rng: XorShift32, x: number, y: number, i: number, gx: number, gy: number, px: number, py: number
): boolean {
  const w = grid.width;
  const through = (dx: number, dy: number, reach: number): boolean => {
    for (let s = 1; s <= reach + 1; s++) {
      const tx = x + dx * s;
      const ty = y + dy * s;
      if (!grid.inBounds(tx, ty)) return false;
      const id = grid.type[ty * w + tx];
      if (isStanding(id)) continue;
      if (s === 1 || id !== MAT.EMPTY) return false;
      grid.swapCellsXY(x, y, i, tx, ty, ty * w + tx);
      return true;
    }
    return false;
  };
  if (through(gx, gy, SEEP_DOWN)) return true;
  const d = rng.chance(0.5) ? 1 : -1;
  return through(px * d, py * d, SEEP_ACROSS) || through(-px * d, -py * d, SEEP_ACROSS);
}

/** How readily each gas moves per tick in open air: the further its density is from air, the faster. */
function gasPace(id: MatId): number {
  if (id === MAT.HYDROGEN) return 1;
  if (id === MAT.STEAM) return 0.85;
  if (id === MAT.SMOKE) return 0.7;
  if (id === MAT.PROPANE) return 0.55;
  return 0.45;
}
let pressureProbesThisTick = 0;

function getGravityAxes(gravityAngle: number): { gx: number; gy: number; px: number; py: number } {
  const rad = (gravityAngle * Math.PI) / 180;
  const fx = -Math.sin(rad);
  const fy = Math.cos(rad);
  const gx = Math.abs(fx) > 0.38 ? (fx > 0 ? 1 : -1) : 0;
  const gy = Math.abs(fy) > 0.38 ? (fy > 0 ? 1 : -1) : 0;
  if (gx === 0 && gy === 0) return { gx: 0, gy: 1, px: 1, py: 0 };
  return { gx, gy, px: gy !== 0 ? 1 : 0, py: gx !== 0 ? 1 : 0 };
}

function canDisplace(srcDensity: number, targetId: MatId): boolean {
  if (targetId === MAT.EMPTY) return true;
  const st = MAT_STATE[targetId];
  return st === STATE_GAS || (st === STATE_LIQUID && srcDensity > MAT_DENSITY[targetId]);
}

function isAirOrGas(targetId: MatId): boolean {
  return MAT_IS_AIR_OR_GAS[targetId] !== 0;
}

function canDisplaceGas(srcDensity: number, targetId: MatId): boolean {
  if (targetId === MAT.EMPTY) return true;
  if (MAT_STATE[targetId] !== STATE_GAS) return false;
  // Inverted buoyancy rule: rising light gases (density < 0) swap upward with denser gases;
  // heavy sinking gases (density >= 0) swap downward with lighter gases.
  return srcDensity < 0 ? MAT_DENSITY[targetId] > srcDensity : MAT_DENSITY[targetId] < srcDensity;
}

function tryTumbleDryPowder(
  grid: Grid,
  rng: XorShift32,
  x: number,
  y: number,
  i: number
): void {
  const w = stepW;
  const h = stepH;
  const gx = stepGx;
  const gy = stepGy;
  const px = stepPx;
  const py = stepPy;
  const types = grid.type;

  const ux = x - gx;
  const uy = y - gy;
  if (ux >= 0 && ux < w && uy >= 0 && uy < h && !isAirOrGas(types[uy * w + ux])) {
    return;
  }

  const sxL1 = x - px;
  const syL1 = y - py;
  const sxL2 = sxL1 - px;
  const syL2 = syL1 - py;
  const bxL2 = sxL2 + gx;
  const byL2 = syL2 + gy;
  const tL =
    sxL2 >= 0 &&
    sxL2 < w &&
    syL2 >= 0 &&
    syL2 < h &&
    bxL2 >= 0 &&
    bxL2 < w &&
    byL2 >= 0 &&
    byL2 < h &&
    isAirOrGas(types[syL1 * w + sxL1]) &&
    isAirOrGas(types[syL2 * w + sxL2]) &&
    isAirOrGas(types[byL2 * w + bxL2]);

  const sxR1 = x + px;
  const syR1 = y + py;
  const sxR2 = sxR1 + px;
  const syR2 = syR1 + py;
  const bxR2 = sxR2 + gx;
  const byR2 = syR2 + gy;
  const tR =
    sxR2 >= 0 &&
    sxR2 < w &&
    syR2 >= 0 &&
    syR2 < h &&
    bxR2 >= 0 &&
    bxR2 < w &&
    byR2 >= 0 &&
    byR2 < h &&
    isAirOrGas(types[syR1 * w + sxR1]) &&
    isAirOrGas(types[syR2 * w + sxR2]) &&
    isAirOrGas(types[byR2 * w + bxR2]);

  if (tL || tR) {
    const d = tL && tR ? (rng.chance(0.5) ? -1 : 1) : tL ? -1 : 1;
    const tx = x + px * d;
    const ty = y + py * d;
    grid.swapCellsXY(x, y, i, tx, ty, ty * w + tx);
  }
}

function passesStickiness(
  types: Uint8Array,
  grainSeed: number,
  resistSeed: number,
  dx: number,
  dy: number
): boolean {
  if (grainSeed >= resistSeed) return true;
  const ddx = dx + stepGx;
  const ddy = dy + stepGy;
  return ddx >= 0 && ddx < stepW && ddy >= 0 && ddy < stepH && MAT_IS_AIR_OR_GAS[types[ddy * stepW + ddx]] !== 0;
}

function movePowder(
  grid: Grid,
  rng: XorShift32,
  x: number,
  y: number,
  i: number,
  id: MatId,
  flags: number
): void {
  const w = stepW;
  const h = stepH;
  const gx = stepGx;
  const gy = stepGy;
  const px = stepPx;
  const py = stepPy;
  const density = MAT_DENSITY[id];
  const vel = (flags & CELL_FLAG_VEL_MASK) >> CELL_FLAG_VEL_SHIFT;
  const types = grid.type;

  // 1. Straight fall: accelerate up to MAX_FALL_SPEED in air/gas, or swap 1 step into lighter liquid
  const nx1 = x + gx;
  const ny1 = y + gy;
  if (nx1 >= 0 && nx1 < w && ny1 >= 0 && ny1 < h) {
    const ni1 = ny1 * w + nx1;
    const tid1 = types[ni1];
    if (MAT_IS_AIR_OR_GAS[tid1] !== 0) {
      let bestX = nx1;
      let bestY = ny1;
      let bestI = ni1;
      const maxSteps = 1 + vel;
      for (let s = 2; s <= maxSteps; s++) {
        const tx = x + gx * s;
        const ty = y + gy * s;
        if (tx < 0 || tx >= w || ty < 0 || ty >= h) break;
        const ti = ty * w + tx;
        if (MAT_IS_AIR_OR_GAS[types[ti]] !== 0) {
          bestX = tx;
          bestY = ty;
          bestI = ti;
        } else {
          break;
        }
      }
      if (vel < MAX_FALL_SPEED - 1 && rng.chance(FALL_ACCEL_CHANCE)) {
        grid.flags[i] = (flags & ~CELL_FLAG_VEL_MASK) | ((vel + 1) << CELL_FLAG_VEL_SHIFT);
      }
      grid.swapCellsXY(x, y, i, bestX, bestY, bestI);
      return;
    }
    if (MAT_STATE[tid1] === STATE_LIQUID && density > MAT_DENSITY[tid1]) {
      if (vel !== 0) grid.flags[i] = flags & ~CELL_FLAG_VEL_MASK;
      grid.swapCellsXY(x, y, i, nx1, ny1, ni1);
      return;
    }
  }

  if (vel !== 0) {
    grid.flags[i] = flags & ~CELL_FLAG_VEL_MASK;
  }

  // 2. Diagonal slide (random left/right choice ONLY when both sides are free)
  const stick = MAT_STICKINESS[id];
  const grainSeed = stick !== 0 ? grid.seed[i] : 0;
  const resistSeed = stick === 0 ? 0 : stick === 1 ? STICK_1_SEED_MAX : STICK_2_SEED_MAX;

  // under a slanted pull the two ways round a blocked cell are the straight ones beside it
  const slant = gx !== 0 && gy !== 0;
  const lx = slant ? nx1 : nx1 - px;
  const ly = slant ? y : ny1 - py;
  let canL = false;
  if (lx >= 0 && lx < w && ly >= 0 && ly < h) {
    const ltid = types[ly * w + lx];
    if (MAT_IS_AIR_OR_GAS[ltid] !== 0 || (MAT_STATE[ltid] === STATE_LIQUID && density > MAT_DENSITY[ltid])) {
      const slx = x - px;
      const sly = y - py;
      if (slx < 0 || slx >= w || sly < 0 || sly >= h || MAT_STATE[types[sly * w + slx]] !== STATE_SOLID) {
        canL = stick === 0 || passesStickiness(types, grainSeed, resistSeed, lx, ly);
      }
    }
  }

  const rx = slant ? x : nx1 + px;
  const ry = slant ? ny1 : ny1 + py;
  let canR = false;
  if (rx >= 0 && rx < w && ry >= 0 && ry < h) {
    const rtid = types[ry * w + rx];
    if (MAT_IS_AIR_OR_GAS[rtid] !== 0 || (MAT_STATE[rtid] === STATE_LIQUID && density > MAT_DENSITY[rtid])) {
      const srx = x + px;
      const sry = y + py;
      if (srx < 0 || srx >= w || sry < 0 || sry >= h || MAT_STATE[types[sry * w + srx]] !== STATE_SOLID) {
        canR = stick === 0 || passesStickiness(types, grainSeed, resistSeed, rx, ry);
      }
    }
  }

  if (canL || canR) {
    const d = canL && canR ? (rng.chance(0.5) ? -1 : 1) : canL ? -1 : 1;
    const dx = d < 0 ? lx : rx;
    const dy = d < 0 ? ly : ry;
    grid.swapCellsXY(x, y, i, dx, dy, dy * w + dx);
    return;
  }

  // Tilted ground: a grain on the surface creeps two along and one up, which is still downhill
  if (slant && rng.chance(stick === 0 ? 0.6 : 0.25)) {
    const uy = y - gy;
    const tx = x + gx * 2;
    if (uy >= 0 && uy < h && tx >= 0 && tx < w && MAT_IS_AIR_OR_GAS[types[uy * w + x]] !== 0 &&
      MAT_IS_AIR_OR_GAS[types[uy * w + x + gx]] !== 0 && MAT_IS_AIR_OR_GAS[types[uy * w + tx]] !== 0) {
      grid.swapCellsXY(x, y, i, tx, uy, uy * w + tx);
      return;
    }
    grid.wakeCell(x, y);
  }

  // 3. Dry powder angle-of-repose relaxation (deferred seed read + cold branch factored out)
  if (stick === 0 && grid.seed[i] < DRY_TUMBLE_SEED_MAX) {
    tryTumbleDryPowder(grid, rng, x, y, i);
  }
}

function tryEqualizeLiquidPressure(
  grid: Grid,
  x: number,
  y: number,
  i: number,
  id: MatId
): boolean {
  const w = stepW;
  const gx = stepGx;
  const gy = stepGy;
  const px = stepPx;
  const py = stepPy;

  // Only probe from free liquid surface cells sitting atop a vertical liquid column
  const ax = x - gx;
  const ay = y - gy;
  if (grid.inBounds(ax, ay) && !isAirOrGas(grid.type[ay * w + ax])) return false;

  const bx = x + gx;
  const by = y + gy;
  if (!grid.inBounds(bx, by) || MAT_STATE[grid.type[by * w + bx]] !== STATE_LIQUID) {
    return false;
  }

  pressureProbesThisTick++;

  const stamp = grid.nextPressureStamp();
  const q = grid.pressureQueue;
  const seen = grid.pressureSeenStamp;
  const candLiq = grid.pressureCandLiq;
  const candEmpty = grid.pressureCandEmpty;
  let head = 0;
  let tail = 0;
  q[tail++] = i;
  seen[i] = stamp;

  let minLiqProj = 1e9;
  let liqCount = 0;
  let maxEmptyProj = -1e9;
  let emptyCount = 0;

  while (head < tail) {
    const cur = q[head++];
    const cx = cur % w;
    const cy = (cur / w) | 0;

    const aboveX = cx - gx;
    const aboveY = cy - gy;
    const freeSurface = !grid.inBounds(aboveX, aboveY) || isAirOrGas(grid.type[aboveY * w + aboveX]);
    if (freeSurface) {
      const cProj = cx * gx + cy * gy;
      if (cProj < minLiqProj) {
        minLiqProj = cProj;
        liqCount = 0;
        candLiq[liqCount++] = cur;
      } else if (cProj === minLiqProj && liqCount < PRESSURE_BATCH_SWAPS) {
        candLiq[liqCount++] = cur;
      }
    }

    // Explore 4 neighbors: gravity-down first, sides, then upward
    for (let dirIdx = 0; dirIdx < 4; dirIdx++) {
      let nx: number;
      let ny: number;
      if (dirIdx === 0) {
        nx = cx + gx;
        ny = cy + gy;
      } else if (dirIdx === 1) {
        nx = cx - px;
        ny = cy - py;
      } else if (dirIdx === 2) {
        nx = cx + px;
        ny = cy + py;
      } else {
        nx = cx - gx;
        ny = cy - gy;
      }

      if (!grid.inBounds(nx, ny)) continue;
      const ni = ny * w + nx;
      const tid = grid.type[ni];

      if (isAirOrGas(tid)) {
        if (seen[ni] !== stamp) {
          const eProj = nx * gx + ny * gy;
          if (eProj >= maxEmptyProj) {
            // Require physical support underneath target along gravity so water never teleports into mid-air
            const sx = nx + gx;
            const sy = ny + gy;
            if (!grid.inBounds(sx, sy) || !isAirOrGas(grid.type[sy * w + sx])) {
              seen[ni] = stamp;
              if (eProj > maxEmptyProj) {
                maxEmptyProj = eProj;
                emptyCount = 0;
                candEmpty[emptyCount++] = ni;
              } else if (emptyCount < PRESSURE_BATCH_SWAPS) {
                candEmpty[emptyCount++] = ni;
              }
            }
          }
        }
      } else if (tid === id && seen[ni] !== stamp && tail < PRESSURE_BFS_MAX_CELLS) {
        seen[ni] = stamp;
        q[tail++] = ni;
      }
    }
  }

  if (maxEmptyProj > minLiqProj && liqCount > 0 && emptyCount > 0) {
    const swaps = liqCount < emptyCount ? liqCount : emptyCount;
    for (let k = 0; k < swaps; k++) {
      const a = candLiq[k];
      const b = candEmpty[k];
      if (grid.type[a] === id && isAirOrGas(grid.type[b])) {
        const lcx = a % w;
        const lcy = (a / w) | 0;
        const ecx = b % w;
        const ecy = (b / w) | 0;
        grid.swapCellsXY(lcx, lcy, a, ecx, ecy, b);
      }
    }
    return grid.type[i] !== id;
  }
  return false;
}

function moveLiquidLateral(
  grid: Grid,
  rng: XorShift32,
  x: number,
  y: number,
  i: number,
  id: MatId,
  density: number,
  visc: number
): void {
  const w = stepW;
  const h = stepH;
  const gx = stepGx;
  const gy = stepGy;
  const px = stepPx;
  const py = stepPy;
  const types = grid.type;

  // 3. Scan horizontal dispersion up to MAT_DISPERSION[id]
  const disp = MAT_DISPERSION[id] || 1;
  let distL = 0;
  let dropL = 999;
  let bestXL = x;
  let bestYL = y;
  let bestIL = -1;
  for (let s = 1; s <= disp; s++) {
    const sx = x - px * s;
    const sy = y - py * s;
    if (sx < 0 || sx >= w || sy < 0 || sy >= h) break;
    const si = sy * w + sx;
    const stid = types[si];
    if (stid !== MAT.EMPTY && !canDisplace(density, stid)) break;
    distL = s;
    bestXL = sx;
    bestYL = sy;
    bestIL = si;
    const dx = sx + gx;
    const dy = sy + gy;
    if (dx >= 0 && dx < w && dy >= 0 && dy < h) {
      const di = dy * w + dx;
      const dtid = types[di];
      if (dtid === MAT.EMPTY || canDisplace(density, dtid)) {
        dropL = s;
        break;
      }
    }
  }

  let distR = 0;
  let dropR = 999;
  let bestXR = x;
  let bestYR = y;
  let bestIR = -1;
  const maxR = dropL < disp ? dropL : disp;
  for (let s = 1; s <= maxR; s++) {
    const sx = x + px * s;
    const sy = y + py * s;
    if (sx < 0 || sx >= w || sy < 0 || sy >= h) break;
    const si = sy * w + sx;
    const stid = types[si];
    if (MAT_IS_AIR_OR_GAS[stid] === 0 && !(MAT_STATE[stid] === STATE_LIQUID && density > MAT_DENSITY[stid])) break;
    distR = s;
    bestXR = sx;
    bestYR = sy;
    bestIR = si;
    const dx = sx + gx;
    const dy = sy + gy;
    if (dx >= 0 && dx < w && dy >= 0 && dy < h) {
      const dtid = types[dy * w + dx];
      if (MAT_IS_AIR_OR_GAS[dtid] !== 0 || (MAT_STATE[dtid] === STATE_LIQUID && density > MAT_DENSITY[dtid])) {
        dropR = s;
        break;
      }
    }
  }

  // Prefer downward drop first (flows cleanly over ledges/steps)
  if (dropL < 999 || dropR < 999) {
    const goLeft = dropL !== dropR ? dropL < dropR : rng.chance(0.5);
    if (goLeft) {
      grid.swapCellsXY(x, y, i, bestXL, bestYL, bestIL);
    } else {
      grid.swapCellsXY(x, y, i, bestXR, bestYR, bestIR);
    }
    return;
  }

  // 4 & 5. Submerged cells spread flat laterally; free-surface cells equalize hydrostatic pressure
  const ax = x - gx;
  const ay = y - gy;
  const hasWeightAbove = ax >= 0 && ax < w && ay >= 0 && ay < h && MAT_IS_AIR_OR_GAS[types[ay * w + ax]] === 0;
  if (hasWeightAbove) {
    if (distL > 0 || distR > 0) {
      const goLeft = distL !== distR ? distL > distR : rng.chance(0.5);
      if (goLeft) {
        grid.swapCellsXY(x, y, i, bestXL, bestYL, bestIL);
      } else {
        grid.swapCellsXY(x, y, i, bestXR, bestYR, bestIR);
      }
    }
    return;
  }

  if (
    visc <= 2 &&
    pressureProbesThisTick < PRESSURE_MAX_CHECKS_PER_TICK &&
    grid.pressureSeenStamp[i] < grid.tickPressureBaseStamp
  ) {
    tryEqualizeLiquidPressure(grid, x, y, i, id);
  }
}

/** Lava resting in plenty of water chills straight to stone; a small splash just boils off. */
function quenchLava(grid: Grid, rng: XorShift32, x: number, y: number, i: number): boolean {
  const w = stepW;
  const h = stepH;
  const types = grid.type;
  const wet = (t: number) => t === MAT.WATER || t === MAT.SALT_WATER;
  const touching =
    (x > 0 && wet(types[i - 1])) || (x < w - 1 && wet(types[i + 1])) || (y > 0 && wet(types[i - w])) || (y < h - 1 && wet(types[i + w]));
  if (!touching) return false;
  // still sinking through the water: let it reach something first, so rock never hangs mid-water
  const bx = x + stepGx;
  const by = y + stepGy;
  if (bx >= 0 && bx < w && by >= 0 && by < h) {
    const under = types[by * w + bx];
    if (under === 0 || MAT_STATE[under] === STATE_LIQUID) return false;
  }
  let water = 0;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h && wet(types[i + dy * w + dx])) water++;
    }
  }
  if (water < 8) return false;
  grid.setCell(x, y, MAT.STONE, rng, 250);
  grid.wakeCell(x, y);
  const uy = y - 1;
  if (uy >= 0 && wet(types[i - w]) && rng.chance(0.3)) grid.setCell(x, uy, MAT.STEAM, rng, 140);
  return true;
}

function moveLiquid(
  grid: Grid,
  rng: XorShift32,
  x: number,
  y: number,
  i: number,
  id: MatId,
  flags: number
): void {
  if (id === MAT.LAVA && quenchLava(grid, rng, x, y, i)) return;
  const visc = MAT_VISCOSITY[id];
  // Molten materials stiffen as they cool: runny above ~1200 C, nearly set near 800 C.
  // Moving on most ticks (instead of skipping randomly) keeps the flow smooth.
  if (id === MAT.LAVA || id === MAT.MOLTEN_GLASS || id === MAT.MOLTEN_METAL || id === MAT.MOLTEN_COPPER) {
    const tC = HEAT_Q_TO_C[grid.heat[i]];
    const move = tC >= 1200 ? 0.92 : tC <= 800 ? 0.3 : 0.3 + ((tC - 800) / 400) * 0.62;
    // Convection: cooled surface melt sinks and hot melt from below rises, so a big pool
    // cools throughout instead of only growing a skin of solid on top.
    {
      const ww = stepW;
      const below = i + ww;
      if (y + 1 < stepH && grid.type[below] === id && grid.heat[below] > grid.heat[i] + 1 && rng.chance(0.5)) {
        const t = grid.heat[i];
        grid.heat[i] = grid.heat[below];
        grid.heat[below] = t;
        grid.wakeCell(x, y);
        grid.wakeCell(x, y + 1);
      }
      const dir = rng.chance(0.5) ? 1 : -1;
      const sx = x + dir;
      if (sx >= 0 && sx < ww && grid.type[i + dir] === id && rng.chance(0.25)) {
        const a = grid.heat[i];
        const b = grid.heat[i + dir];
        if (a !== b) {
          const m = (a + b) >> 1;
          grid.heat[i] = m;
          grid.heat[i + dir] = a + b - m;
        }
      }
    }
    if (rng.nextFloat() > move) return;
  }

  const w = stepW;
  const h = stepH;
  const gx = stepGx;
  const gy = stepGy;
  const px = stepPx;
  const py = stepPy;
  const density = MAT_DENSITY[id];
  const vel = (flags & CELL_FLAG_VEL_MASK) >> CELL_FLAG_VEL_SHIFT;
  const types = grid.type;

  // Buoyancy: mercury is so dense that sand, gravel and other powders under it float up
  if (id === MAT.MERCURY) {
    const ux = x + gx;
    const uy = y + gy;
    if (ux >= 0 && ux < w && uy >= 0 && uy < h) {
      const ui = uy * w + ux;
      const tu = types[ui];
      if (tu !== MAT.URANIUM && MAT_STATE[tu] === STATE_POWDER && MAT_DENSITY[tu] < density) {
        grid.wakeCell(x, y);
        grid.wakeCell(ux, uy);
        if (rng.chance(0.6)) {
          grid.swapCellsXY(x, y, i, ux, uy, ui);
          return;
        }
      }
    }
  }

  // 1. Straight fall: accelerate up to MAX_FALL_SPEED in air/gas, or swap 1 step with lighter liquid
  const nx1 = x + gx;
  const ny1 = y + gy;
  if (nx1 >= 0 && nx1 < w && ny1 >= 0 && ny1 < h) {
    const ni1 = ny1 * w + nx1;
    const tid1 = types[ni1];
    if (MAT_IS_AIR_OR_GAS[tid1] !== 0) {
      let bestX = nx1;
      let bestY = ny1;
      let bestI = ni1;
      const maxSteps = visc >= 3 ? 1 : 1 + vel;
      for (let s = 2; s <= maxSteps; s++) {
        const tx = x + gx * s;
        const ty = y + gy * s;
        if (tx < 0 || tx >= w || ty < 0 || ty >= h) break;
        const ti = ty * w + tx;
        if (MAT_IS_AIR_OR_GAS[types[ti]] !== 0) {
          bestX = tx;
          bestY = ty;
          bestI = ti;
        } else {
          break;
        }
      }
      if (visc <= 2 && vel < MAX_FALL_SPEED - 1 && rng.chance(FALL_ACCEL_CHANCE)) {
        grid.flags[i] = (flags & ~CELL_FLAG_VEL_MASK) | ((vel + 1) << CELL_FLAG_VEL_SHIFT);
      }
      grid.swapCellsXY(x, y, i, bestX, bestY, bestI);
      return;
    }
    if (MAT_STATE[tid1] === STATE_LIQUID && density > MAT_DENSITY[tid1]) {
      if (vel !== 0) grid.flags[i] = flags & ~CELL_FLAG_VEL_MASK;
      grid.swapCellsXY(x, y, i, nx1, ny1, ni1);
      return;
    }
  }

  if (vel !== 0) {
    grid.flags[i] = flags & ~CELL_FLAG_VEL_MASK;
  }

  // 2. Diagonal down (random left/right choice ONLY when both diagonals are free)
  const lx = nx1 - px;
  const ly = ny1 - py;
  let canL = false;
  if (lx >= 0 && lx < w && ly >= 0 && ly < h) {
    const ltid = types[ly * w + lx];
    if (MAT_IS_AIR_OR_GAS[ltid] !== 0 || (MAT_STATE[ltid] === STATE_LIQUID && density > MAT_DENSITY[ltid])) {
      const slx = x - px;
      const sly = y - py;
      canL = slx < 0 || slx >= w || sly < 0 || sly >= h || MAT_STATE[types[sly * w + slx]] !== STATE_SOLID;
    }
  }

  const rx = nx1 + px;
  const ry = ny1 + py;
  let canR = false;
  if (rx >= 0 && rx < w && ry >= 0 && ry < h) {
    const rtid = types[ry * w + rx];
    if (MAT_IS_AIR_OR_GAS[rtid] !== 0 || (MAT_STATE[rtid] === STATE_LIQUID && density > MAT_DENSITY[rtid])) {
      const srx = x + px;
      const sry = y + py;
      canR = srx < 0 || srx >= w || sry < 0 || sry >= h || MAT_STATE[types[sry * w + srx]] !== STATE_SOLID;
    }
  }

  if (canL || canR) {
    const d = canL && canR ? (rng.chance(0.5) ? -1 : 1) : canL ? -1 : 1;
    const dx = nx1 + px * d;
    const dy = ny1 + py * d;
    grid.swapCellsXY(x, y, i, dx, dy, dy * w + dx);
    return;
  }

  // a trunk or a stalk is no wall: water gets round it to the other side
  if (seepPastPlants(grid, rng, x, y, i, gx, gy, px, py)) return;

  moveLiquidLateral(grid, rng, x, y, i, id, density, visc);
}

function moveGas(
  grid: Grid,
  rng: XorShift32,
  x: number,
  y: number,
  i: number,
  id: MatId
): void {
  const w = stepW;
  const gx = stepGx;
  const gy = stepGy;
  const px = stepPx;
  const py = stepPy;
  const density = MAT_DENSITY[id];
  // Steam bubbles deep under water give their heat away and condense before surfacing,
  // so heavy boiling no longer piles up bubbles and bulges the water surface
  if (id === MAT.STEAM && y >= 6 && rng.chance(0.08)) {
    const t = grid.type;
    const up = t[i - w];
    const far = t[i - 6 * w];
    if ((up === MAT.WATER || up === MAT.STEAM) && far === MAT.WATER) {
      grid.setCell(x, y, MAT.WATER, rng, 90);
      grid.wakeCell(x, y);
      return;
    }
  }

  // Diffusion: molecules wander in every direction and different gases mix. In a sealed space this
  // dominates, so gas expands to fill it; in open air buoyancy still wins.
  const sealed = grid.confined !== undefined && grid.confined[i] === 1;
  // inside a sealed space buoyancy is only a gentle bias, so gas fills the whole volume
  if (rng.chance(sealed ? 0.97 : 0.08)) {
    const d = rng.nextInt(4);
    const dx = d === 0 ? -1 : d === 1 ? 1 : 0;
    const dy = d === 2 ? -1 : d === 3 ? 1 : 0;
    const hop = sealed ? 1 + rng.nextInt(3) : 1;
    let tx = x;
    let ty = y;
    for (let s = 1; s <= hop; s++) {
      const nx = x + dx * s;
      const ny = y + dy * s;
      if (!grid.inBounds(nx, ny)) break;
      const other = grid.type[ny * w + nx];
      if (other !== MAT.EMPTY && (other === id || MAT_STATE[other] !== STATE_GAS)) break;
      tx = nx;
      ty = ny;
    }
    if (tx !== x || ty !== y) {
      grid.swapCellsXY(x, y, i, tx, ty, ty * w + tx);
      return;
    }
    if (sealed) {
      grid.wakeCell(x, y);
      return;
    }
  }

  // a heavy gas that is hot enough is lighter than the air around it
  const rise = density < 0 || HEAT_Q_TO_C[grid.heat[i]] > 150 ? -1 : 1;
  const rx = gx * rise;
  const ry = gy * rise;

  if (!sealed) {
    const heatC = HEAT_Q_TO_C[grid.heat[i]];
    // heavier or nearly air-weight gases drift lazily; hot gas is driven harder
    if (!rng.chance(gasPace(id) + (heatC > 100 ? 0.25 : 0))) {
      grid.wakeCell(x, y);
      return;
    }
    // Turbulence: slowly shifting eddies pull neighbouring gas the same way, so plumes billow
    if (rng.chance(0.45)) {
      const eddy = Math.sin(x * 0.19 + y * 0.07 + stepTick * 0.035) + Math.sin(y * 0.16 - x * 0.05 - stepTick * 0.051);
      const side = eddy > 0 ? 1 : -1;
      const lift = rng.chance(id === MAT.PROPANE ? 0.4 : 0.7) ? 1 : 0;
      const tx = x + rx * lift + px * side;
      const ty = y + ry * lift + py * side;
      if (grid.inBounds(tx, ty) && canDisplaceGas(density, grid.type[ty * w + tx])) {
        grid.swapCellsXY(x, y, i, tx, ty, ty * w + tx);
        return;
      }
    }
  }

  // 1. Straight vertical rise (or sink for heavy gas like Propane)
  const vx = x + rx;
  const vy = y + ry;
  if (grid.inBounds(vx, vy)) {
    const vi = vy * w + vx;
    if (canDisplaceGas(density, grid.type[vi])) {
      grid.swapCellsXY(x, y, i, vx, vy, vi);
      return;
    }
  }

  // 2. Diagonal rise/sink (random choice ONLY when both diagonals are free)
  const lx = vx - px;
  const ly = vy - py;
  const li = ly * w + lx;
  const canL = grid.inBounds(lx, ly) && canDisplaceGas(density, grid.type[li]);

  const dxR = vx + px;
  const dyR = vy + py;
  const ri = dyR * w + dxR;
  const canR = grid.inBounds(dxR, dyR) && canDisplaceGas(density, grid.type[ri]);

  if (canL || canR) {
    const d = canL && canR ? (rng.chance(0.5) ? -1 : 1) : canL ? -1 : 1;
    const tx = vx + px * d;
    const ty = vy + py * d;
    grid.swapCellsXY(x, y, i, tx, ty, ty * w + tx);
    return;
  }

  // 3. Horizontal gas dispersion up to MAT_DISPERSION[id] (random ONLY on tie)
  const disp = MAT_DISPERSION[id] || 2;
  let distL = 0;
  let bestXL = x;
  let bestYL = y;
  let bestIL = -1;
  for (let s = 1; s <= disp; s++) {
    const sx = x - px * s;
    const sy = y - py * s;
    if (!grid.inBounds(sx, sy)) break;
    const si = sy * w + sx;
    if (!canDisplaceGas(density, grid.type[si])) break;
    distL = s;
    bestXL = sx;
    bestYL = sy;
    bestIL = si;
  }

  let distR = 0;
  let bestXR = x;
  let bestYR = y;
  let bestIR = -1;
  for (let s = 1; s <= disp; s++) {
    const sx = x + px * s;
    const sy = y + py * s;
    if (!grid.inBounds(sx, sy)) break;
    const si = sy * w + sx;
    if (!canDisplaceGas(density, grid.type[si])) break;
    distR = s;
    bestXR = sx;
    bestYR = sy;
    bestIR = si;
  }

  if (distL > 0 || distR > 0) {
    const goLeft = distL === distR ? rng.chance(0.5) : distL > distR;
    if (goLeft) {
      grid.swapCellsXY(x, y, i, bestXL, bestYL, bestIL);
    } else {
      grid.swapCellsXY(x, y, i, bestXR, bestYR, bestIR);
    }
  }
}

function transitionProb(baseProb: number, excessC: number): number {
  const p = baseProb * (1 + (excessC > 0 ? excessC / TRANSITION_OVERHEAT_SCALE_C : 0));
  return p >= 1 ? 1 : p;
}

function applyDeltaC(curQ: number, deltaC: number, rng: XorShift32): number {
  const targetC = HEAT_Q_TO_C[curQ] + deltaC;
  if (targetC <= HEAT_MIN_C) return 0;
  if (targetC >= HEAT_MAX_C) return 255;

  if (targetC >= -64 && targetC <= 111) {
    const f = targetC + HEAT_LINEAR_OFFSET;
    const q0 = Math.floor(f);
    const frac = f - q0;
    const q = frac > 0 && rng.chance(frac) ? q0 + 1 : q0;
    return q < HEAT_LINEAR_MIN_Q ? HEAT_LINEAR_MIN_Q : q > HEAT_LINEAR_MAX_Q ? HEAT_LINEAR_MAX_Q : q;
  }

  if (targetC >= HEAT_HIGH_BASE_C) {
    const f = HEAT_HIGH_MIN_Q + (targetC - HEAT_HIGH_BASE_C) / HEAT_HIGH_STEP_C;
    const q0 = Math.floor(f);
    const frac = f - q0;
    const q = frac > 0 && rng.chance(frac) ? q0 + 1 : q0;
    return q > 255 ? 255 : q;
  }

  if (targetC > 111) {
    const frac = (targetC - 111) / (HEAT_HIGH_BASE_C - 111);
    return rng.chance(frac) ? HEAT_HIGH_MIN_Q : HEAT_LINEAR_MAX_Q;
  }

  if (targetC <= -70) {
    const f = (targetC - HEAT_MIN_C) / 10;
    const q0 = Math.floor(f);
    const frac = f - q0;
    const q = frac > 0 && rng.chance(frac) ? q0 + 1 : q0;
    return q < 0 ? 0 : q > HEAT_CRYO_MAX_Q ? HEAT_CRYO_MAX_Q : q;
  }

  const frac = (targetC + 70) / 6;
  return rng.chance(frac) ? HEAT_LINEAR_MIN_Q : HEAT_CRYO_MAX_Q;
}

function conductPair(
  grid: Grid,
  rng: XorShift32,
  types: Uint8Array,
  heat: Uint8Array,
  nextHeat: Uint8Array,
  i: number,
  x: number,
  y: number,
  qA: number,
  cond: number,
  ni: number,
  nx: number,
  ny: number,
  wakeTargetThermal: boolean
): void {
  const qB = heat[ni];
  if (qA === qB) return;
  const ncond = MAT_CONDUCT_HEAT[types[ni]];
  const k = (cond < ncond ? cond : ncond) * THERMAL_DIFFUSION_GAIN;
  if (k <= THERMAL_MIN_CONDUCT) return;

  const diffC = (HEAT_Q_TO_C[qB] - HEAT_Q_TO_C[qA]) * k;
  // The same energy moves both ways; the cell with more thermal mass changes temperature less
  const capA = MAT_HEAT_CAP[types[i]];
  const capB = MAT_HEAT_CAP[types[ni]];
  const prevNextA = nextHeat[i];
  const nvA = applyDeltaC(prevNextA, diffC / capA, rng);
  if (nvA !== prevNextA) {
    nextHeat[i] = nvA;
    grid.wakeCell(x, y);
  }

  const prevNextB = nextHeat[ni];
  const nvB = applyDeltaC(prevNextB, -diffC / capB, rng);
  if (nvB !== prevNextB) {
    nextHeat[ni] = nvB;
    grid.wakeCell(nx, ny);
    if (wakeTargetThermal) grid.wakeThermalCell(nx, ny);
  }
}

function stepThermals(
  grid: Grid,
  rng: XorShift32,
  hooks: ReactionHooks
): void {
  const w = grid.width;
  const h = grid.height;
  const chunksX = grid.chunksX;
  const chunksY = grid.chunksY;
  const numChunks = grid.numChunks;
  const ambQ = grid.ambientHeatQ;
  const ambC = HEAT_Q_TO_C[ambQ];
  const types = grid.type;
  const heat = grid.heat;
  const nextHeat = grid.nextHeat;
  const chunkThermal = grid.chunkThermalActive;
  const chunkIdle = grid.chunkIdleTicks;

  // Quick check & C++-fast copy for thermally active chunks (needed so neighbor-chunk conduction never reads stale nextHeat)
  let thermalChunkCount = 0;
  for (let c = 0; c < numChunks; c++) {
    if (chunkThermal[c] !== 0 && chunkIdle[c] < CHUNK_SLEEP_TICKS) {
      thermalChunkCount++;
    }
  }
  if (thermalChunkCount === 0) return;

  nextHeat.set(heat);

  // 1. Symmetric 4-neighbor thermal conduction, world-border heat loss, & table-driven heat sources
  for (let cy = 0; cy < chunksY; cy++) {
    const y0 = cy << CHUNK_SHIFT;
    const y1 = Math.min(h, y0 + CHUNK_SIZE);
    const chunkRow = cy * chunksX;
    for (let cx = 0; cx < chunksX; cx++) {
      const cIdx = chunkRow + cx;
      if (chunkThermal[cIdx] === 0 || chunkIdle[cIdx] >= CHUNK_SLEEP_TICKS) continue;
      const x0 = cx << CHUNK_SHIFT;
      const x1 = Math.min(w, x0 + CHUNK_SIZE);

      const leftChunkCold =
        cx > 0 && (chunkThermal[cIdx - 1] === 0 || chunkIdle[cIdx - 1] >= CHUNK_SLEEP_TICKS);
      const upChunkCold =
        cy > 0 &&
        (chunkThermal[cIdx - chunksX] === 0 || chunkIdle[cIdx - chunksX] >= CHUNK_SLEEP_TICKS);

      for (let y = y0; y < y1; y++) {
        const row = y * w;
        for (let x = x0; x < x1; x++) {
          const i = row + x;
          const id = types[i];
          let qA = heat[i];

          // Table-driven active heat sources (sustained heat, active ember heat, self-heating, criticality)
          if ((MAT_FLAGS[id] & MFLAG_THERMAL_SOURCE) !== 0) {
            const sustainQ = MAT_SUSTAIN_HEAT_Q[id];
            if (sustainQ > 0 && qA < sustainQ) {
              qA = sustainQ;
              nextHeat[i] = sustainQ;
            }
            const activeQ = MAT_ACTIVE_HEAT_Q[id];
            if (activeQ > 0 && grid.data[i] > 0 && qA < activeQ) {
              qA = activeQ;
              nextHeat[i] = activeQ;
            }
            const selfRate = MAT_SELF_HEAT_RATE[id];
            if (selfRate > 0) {
              grid.wakeCell(x, y);
              let rate = selfRate;
              if (id === MAT.URANIUM) {
                // Chain reaction needs critical mass: count uranium in the surrounding 5x5 window.
                let n = 0;
                let coolant = 0;
                for (let dy = -3; dy <= 3; dy++) {
                  const yy = y + dy;
                  if (yy < 0 || yy >= h) continue;
                  for (let dx = -3; dx <= 3; dx++) {
                    const xx = x + dx;
                    const near = dx >= -2 && dx <= 2 && dy >= -2 && dy <= 2;
                    if (xx < 0 || xx >= w) continue;
                    const tt = types[yy * w + xx];
                    if (tt === MAT.URANIUM) { if (near) n++; }
                    else if (tt === MAT.WATER || tt === MAT.SALT_WATER || tt === MAT.LIQUID_NITROGEN) coolant++;
                  }
                }
                const f = Math.max(
                  0,
                  Math.min(1, (n - URANIUM_CRITICAL_MASS_MIN) / (URANIUM_CRITICAL_MASS_FULL - URANIUM_CRITICAL_MASS_MIN))
                );
                // Coolant around the fuel absorbs neutrons and heat: a well-cooled pile stays subcritical.
                rate += URANIUM_FISSION_HEAT_C_PER_TICK * f * f * Math.max(0, 1 - coolant / 7);
              }
              const pInc = rate / heatStepSizeC(qA);
              if (rng.chance(pInc) && qA < 255) {
                qA++;
                if (nextHeat[i] < 255) nextHeat[i]++;
              }
              if (qA > MAT_CRITICAL_HEAT_Q[id] && rng.chance(MAT_CRITICAL_PROB[id])) {
                // a large enough mass of uranium goes off as a nuclear blast instead
                if (id === MAT.URANIUM && hooks.onNuke?.(x, y)) return;
                explodeGrid(
                  grid,
                  rng,
                  x,
                  y,
                  MAT_CRITICAL_RADIUS[id],
                  MAT_CRITICAL_HEAT_C[id],
                  true,
                  hooks
                );
                return;
              }
            }
          }

          const cond = MAT_CONDUCT_HEAT[id];
          if (cond > 0.003) {
            // Left border of active chunk into cold/sleeping left chunk ensures full 4-neighbor symmetry
            if (x === x0 && leftChunkCold && qA !== heat[i - 1]) {
              conductPair(grid, rng, types, heat, nextHeat, i, x, y, qA, cond, i - 1, x - 1, y, true);
            }
            // Top border of active chunk into cold/sleeping upper chunk ensures full 4-neighbor symmetry
            if (y === y0 && upChunkCold && qA !== heat[i - w]) {
              conductPair(grid, rng, types, heat, nextHeat, i, x, y, qA, cond, i - w, x, y - 1, true);
            }

            if (x < w - 1 && qA !== heat[i + 1]) {
              conductPair(
                grid,
                rng,
                types,
                heat,
                nextHeat,
                i,
                x,
                y,
                qA,
                cond,
                i + 1,
                x + 1,
                y,
                (x & CHUNK_MASK) === CHUNK_MASK
              );
            }

            if (y < h - 1 && qA !== heat[i + w]) {
              conductPair(
                grid,
                rng,
                types,
                heat,
                nextHeat,
                i,
                x,
                y,
                qA,
                cond,
                i + w,
                x,
                y + 1,
                (y & CHUNK_MASK) === CHUNK_MASK
              );
            }

            // World border heat loss scaled by air coefficient (corners lose across both exposed faces)
            if (qA !== ambQ && (x === 0 || x === w - 1 || y === 0 || y === h - 1)) {
              const exposedFaces =
                (x === 0 || x === w - 1 ? 1 : 0) + (y === 0 || y === h - 1 ? 1 : 0);
              const kBorder =
                (cond < AIR_CONDUCT_HEAT ? cond : AIR_CONDUCT_HEAT) *
                THERMAL_DIFFUSION_GAIN *
                THERMAL_BORDER_LOSS_MULT *
                exposedFaces;
              if (kBorder > THERMAL_MIN_CONDUCT) {
                const diffC = (ambC - HEAT_Q_TO_C[qA]) * kBorder;
                const prevNext = nextHeat[i];
                const nv = applyDeltaC(prevNext, diffC, rng);
                if (nv !== prevNext) {
                  nextHeat[i] = nv;
                  grid.wakeCell(x, y);
                }
              }
            }
          }

          // Proportional cooling/warming of empty air cells toward ambient temperature
          if (id === MAT.EMPTY && nextHeat[i] !== ambQ) {
            const curQ = nextHeat[i];
            const diffC = (ambC - HEAT_Q_TO_C[curQ]) * AIR_AMBIENT_COOL_COEFF;
            const nv = applyDeltaC(curQ, diffC, rng);
            if (nv !== curQ) {
              nextHeat[i] = nv;
              grid.wakeCell(x, y);
            }
          }
        }
      }
    }
  }

  // 2. Commit quantized temperatures & trigger table-driven probabilistic transitions
  for (let cy = 0; cy < chunksY; cy++) {
    const y0 = cy << CHUNK_SHIFT;
    const y1 = Math.min(h, y0 + CHUNK_SIZE);
    const chunkRow = cy * chunksX;
    for (let cx = 0; cx < chunksX; cx++) {
      const cIdx = chunkRow + cx;
      if (chunkThermal[cIdx] === 0 || chunkIdle[cIdx] >= CHUNK_SLEEP_TICKS) continue;
      const x0 = cx << CHUNK_SHIFT;
      const x1 = Math.min(w, x0 + CHUNK_SIZE);
      let chunkStillHasThermal = false;

      for (let y = y0; y < y1; y++) {
        const row = y * w;
        for (let x = x0; x < x1; x++) {
          const i = row + x;
          const tq = nextHeat[i];
          const prevQ = heat[i];
          if (tq !== prevQ) {
            heat[i] = tq;
            grid.wakeCell(x, y);
            grid.wakeThermalCell(x, y);
            chunkStillHasThermal = true;
          } else if (tq !== ambQ) {
            chunkStillHasThermal = true;
          }

          const id = types[i];
          if (id === MAT.EMPTY || id === MAT.INDESTRUCTIBLE) continue;

          if ((MAT_FLAGS[id] & MFLAG_THERMAL_SOURCE) !== 0) {
            chunkStillHasThermal = true;
          }

          // Single range check skips MELT/BOIL/FREEZE/IGNITE lookups for sub-threshold cells
          if (tq < MAT_THERM_HOT_TRIG_Q[id] && tq > MAT_THERM_COLD_TRIG_Q[id]) continue;

          if (MAT_HAS_MELT[id] && tq >= MAT_MELT_HEAT_Q[id]) {
            chunkStillHasThermal = true;
            const excessC = HEAT_Q_TO_C[tq] - HEAT_Q_TO_C[MAT_MELT_HEAT_Q[id]];
            if (rng.chance(transitionProb(MAT_MELT_PROB[id], excessC))) {
              types[i] = MAT_MELT_INTO[id];
              grid.data[i] = 0;
              grid.wakeCell(x, y);
              continue;
            }
          }

          if (MAT_HAS_BOIL[id] && tq >= MAT_BOIL_HEAT_Q[id]) {
            chunkStillHasThermal = true;
            const excessC = HEAT_Q_TO_C[tq] - HEAT_Q_TO_C[MAT_BOIL_HEAT_Q[id]];
            if (rng.chance(transitionProb(MAT_BOIL_PROB[id], excessC))) {
              const altInto = MAT_BOIL_ALT_INTO[id];
              types[i] =
                altInto !== 0 && rng.chance(MAT_BOIL_ALT_PROB[id]) ? altInto : MAT_BOIL_INTO[id];
              grid.data[i] = 0;
              grid.wakeCell(x, y);
              continue;
            }
          }

          if (MAT_HAS_FREEZE[id] && tq <= MAT_FREEZE_HEAT_Q[id]) {
            chunkStillHasThermal = true;
            const excessC = HEAT_Q_TO_C[MAT_FREEZE_HEAT_Q[id]] - HEAT_Q_TO_C[tq];
            if (rng.chance(transitionProb(MAT_FREEZE_PROB[id], excessC))) {
              types[i] = MAT_FREEZE_INTO[id];
              grid.data[i] = 0;
              grid.wakeCell(x, y);
              continue;
            }
          }

          if (MAT_HAS_IGNITE[id] && tq >= MAT_IGNITE_HEAT_Q[id]) {
            chunkStillHasThermal = true;
            // Shut away from air, wood and coal cannot catch; the wood bakes into charcoal
            if ((id === MAT.WOOD || id === MAT.COAL) && grid.data[i] === 0 && sealedFromAir(grid, x, y)) {
              if (id === MAT.WOOD && rng.chance(0.02)) {
                types[i] = MAT.COAL;
                grid.wakeCell(x, y);
              }
              continue;
            }
            const excessC = HEAT_Q_TO_C[tq] - HEAT_Q_TO_C[MAT_IGNITE_HEAT_Q[id]];
            if (rng.chance(transitionProb(MAT_IGNITE_PROB[id], excessC))) {
              const mode = MAT_IGNITE_MODE[id];
              if (mode === IGNITE_EXPLODE) {
                explodeGrid(
                  grid,
                  rng,
                  x,
                  y,
                  MAT_EXPLODE_RADIUS[id],
                  MAT_EXPLODE_HEAT_C[id],
                  true,
                  hooks
                );
                if (id === MAT.HYDROGEN || id === MAT.PROPANE) {
                  const prod = id === MAT.HYDROGEN ? MAT.STEAM : MAT.SMOKE;
                  const rr = MAT_EXPLODE_RADIUS[id];
                  for (let k = 0; k < rr * 3; k++) {
                    const px = x + rng.nextInt(rr * 2 + 1) - rr;
                    const py = y + rng.nextInt(rr * 2 + 1) - rr;
                    if (grid.inBounds(px, py) && grid.type[py * grid.width + px] === MAT.EMPTY) {
                      grid.setCell(px, py, prod, rng, prod === MAT.STEAM ? 140 : 300);
                    }
                  }
                }
                continue;
              } else if (mode === IGNITE_EMBER) {
                if (grid.data[i] === 0) {
                  grid.data[i] = MAT_IGNITE_LIFE[id];
                  grid.wakeCell(x, y);
                }
              } else if (mode === IGNITE_FLAME) {
                // Part of the fuel turns straight into its combustion products
                const residue = rng.chance(0.4) ? combustionResidue(id, rng) : MAT.EMPTY;
                if (residue !== MAT.EMPTY) {
                  grid.setCell(x, y, residue, rng, residue === MAT.STEAM ? 130 : 400);
                  grid.wakeCell(x, y);
                  continue;
                }
                types[i] = MAT_IGNITE_INTO[id];
                grid.data[i] = MAT_STATE[id] === STATE_LIQUID ? 70 + rng.nextInt(60) : 24 + rng.nextInt(24);
                const minQ = MAT_IGNITE_HEAT_MIN_Q[id];
                if (heat[i] < minQ) heat[i] = minQ;
                grid.wakeCell(x, y);
              }
            }
          }
        }
      }

      if (!chunkStillHasThermal) {
        chunkThermal[cIdx] = 0;
      }
    }
  }
}

function stepCells(
  grid: Grid,
  rng: XorShift32,
  tickCount: number,
  gravityAngle: number,
  hooks: ReactionHooks
): void {
  const w = grid.width;
  const h = grid.height;
  const chunksX = grid.chunksX;
  const chunksY = grid.chunksY;
  const types = grid.type;
  const flagsArr = grid.flags;
  const states = MAT_STATE;
  const matFlags = MAT_FLAGS;
  const chunkIdle = grid.chunkIdleTicks;

  const { gx, gy, px, py } = getGravityAxes(gravityAngle);
  stepW = w;
  stepH = h;
  stepGx = gx;
  stepGy = gy;
  stepPx = px;
  stepPy = py;
  stepTick = tickCount;
  const flipAlt = (tickCount & 1) === 1;
  const scanYBottomToTop = gy !== 0 ? gy > 0 : flipAlt;
  const scanXRightToLeft = gy === 0 ? gx > 0 : flipAlt;
  pressureProbesThisTick = 0;
  grid.beginPressureTick();

  for (let cyIdx = 0; cyIdx < chunksY; cyIdx++) {
    const cy = scanYBottomToTop ? chunksY - 1 - cyIdx : cyIdx;
    const y0 = cy << CHUNK_SHIFT;
    const y1 = Math.min(h, y0 + CHUNK_SIZE);
    const chunkRow = cy * chunksX;

    // Quick row-band check: skip all 32 rows if every chunk in this band is sleeping
    let anyAwakeInBand = false;
    for (let cx = 0; cx < chunksX; cx++) {
      if (chunkIdle[chunkRow + cx] < CHUNK_SLEEP_TICKS) {
        anyAwakeInBand = true;
        break;
      }
    }
    if (!anyAwakeInBand) continue;

    const yStart = scanYBottomToTop ? y1 - 1 : y0;
    const yEnd = scanYBottomToTop ? y0 - 1 : y1;
    const yStep = scanYBottomToTop ? -1 : 1;

    for (let y = yStart; y !== yEnd; y += yStep) {
      const row = y * w;
      for (let cxi = 0; cxi < chunksX; cxi++) {
        const cx = scanXRightToLeft ? chunksX - 1 - cxi : cxi;
        if (chunkIdle[chunkRow + cx] >= CHUNK_SLEEP_TICKS) continue;

        const x0 = cx << CHUNK_SHIFT;
        const x1 = Math.min(w, x0 + CHUNK_SIZE);
        const xStart = scanXRightToLeft ? x1 - 1 : x0;
        const xEnd = scanXRightToLeft ? x0 - 1 : x1;
        const xStep = scanXRightToLeft ? -1 : 1;

        for (let x = xStart; x !== xEnd; x += xStep) {
          const i = row + x;
          const cellFlags = flagsArr[i];
          if ((cellFlags & CELL_FLAG_UPDATED) !== 0) continue;
          const id = types[i];
          if (id === MAT.EMPTY || id === MAT.INDESTRUCTIBLE || id === MAT.WALL || id === MAT.GOL) {
            continue;
          }

          if ((matFlags[id] & MFLAG_SPECIAL_REACT) !== 0) {
            const disabled = (cellFlags & CELL_FLAG_DISABLED) !== 0;
            if (processSpecialReaction(grid, rng, tickCount, x, y, i, id, disabled, hooks)) {
              continue;
            }
          }

          const st = states[id];
          if (st === STATE_POWDER) {
            movePowder(grid, rng, x, y, i, id, cellFlags);
          } else if (st === STATE_LIQUID) {
            moveLiquid(grid, rng, x, y, i, id, cellFlags);
          } else if (st === STATE_GAS) {
            moveGas(grid, rng, x, y, i, id);
          }
        }
      }
    }
  }
}

function isSolidForEntity(grid: Grid, x: number, y: number): boolean {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (!grid.inBounds(ix, iy)) return true;
  const i = iy * grid.width + ix;
  const id = grid.type[i];
  if (id === MAT.EMPTY || id === MAT.SILK_WEB) return false;
  if (id === MAT.SLIDING_DOOR && grid.data[i] === 1) return false;
  const st = MAT_STATE[id];
  return st === STATE_SOLID || st === STATE_POWDER;
}

function stepEntities(
  grid: Grid,
  rng: XorShift32,
  gravityAngle: number,
  hooks: StepHooks
): void {
  const entities = hooks.entities;
  if (entities.length === 0) return;

  const rad = (gravityAngle * Math.PI) / 180;
  const gx = -Math.sin(rad) * GRAVITY_ACCEL_ENTITY;
  const gy = Math.cos(rad) * GRAVITY_ACCEL_ENTITY;
  const w = grid.width;
  const h = grid.height;

  // Iterate backward so dead entities can be removed in-place without allocating Sets/filter arrays
  for (let idx = entities.length - 1; idx >= 0; idx--) {
    const ent = entities[idx];
    if (ent.body) {
      if (!ent.held) ent.timer++;
      if (!stepBodyEntity(ent, grid, rng, gravityAngle, hooks)) entities.splice(idx, 1);
      continue;
    }
    if (ent.held) continue;
    ent.glow += 0.08;
    ent.timer++;

    const cx = Math.max(0, Math.min(w - 1, Math.round(ent.x)));
    const cy = Math.max(0, Math.min(h - 1, Math.round(ent.y)));
    const ci = cy * w + cx;
    const cellId = grid.type[ci];
    const cellTemp = heatQToCelsius(grid.heat[ci]);

    // Check portals
    if (
      cellId === MAT.PORTAL_A &&
      (grid.flags[ci] & CELL_FLAG_DISABLED) === 0 &&
      grid.portalBCount > 0 &&
      ent.timer > 25
    ) {
      const dest = grid.portalBCells[rng.nextInt(grid.portalBCount)];
      ent.x = dest % w;
      ent.y = ((dest / w) | 0) + 3;
      ent.timer = 0;
      continue;
    } else if (
      cellId === MAT.PORTAL_B &&
      (grid.flags[ci] & CELL_FLAG_DISABLED) === 0 &&
      grid.portalACount > 0 &&
      ent.timer > 25
    ) {
      const dest = grid.portalACells[rng.nextInt(grid.portalACount)];
      ent.x = dest % w;
      ent.y = ((dest / w) | 0) + 3;
      ent.timer = 0;
      continue;
    }

    // Environmental hazards
    const isMolten =
      cellId === MAT.LAVA ||
      cellId === MAT.MOLTEN_GLASS ||
      cellId === MAT.MOLTEN_METAL ||
      cellId === MAT.MOLTEN_COPPER;
    // creatures also cannot live in a dilute acid solution; the stronger it is, the faster
    const solution = cellId === MAT.WATER || cellId === MAT.SALT_WATER ? grid.data[ci] : 0;
    if (solution >= 12 && ent.kind !== 'bomb' && ent.kind !== 'ball' && ent.kind !== 'crate' && rng.chance(solution * 0.0002)) {
      entities.splice(idx, 1);
      continue;
    }

    if (cellId === MAT.ACID || isMolten || (cellId === MAT.FIRE && ent.kind !== 'ball')) {
      if (ent.kind === 'bomb') {
        explodeGrid(grid, rng, cx, cy, 14, 1500, true, hooks);
        entities.splice(idx, 1);
        continue;
      }
      if (ent.kind === 'crate' && (cellId === MAT.FIRE || isMolten)) {
        grid.setCell(cx, cy, MAT.FIRE, rng, 700);
        entities.splice(idx, 1);
        continue;
      }
      if (rng.chance(0.1)) {
        entities.splice(idx, 1);
        continue;
      }
    }

    if (ent.kind === 'bomb' && ent.timer > 220) {
      explodeGrid(grid, rng, cx, cy, 15, 1600, true, hooks);
      entities.splice(idx, 1);
      continue;
    }

    const inWater = cellId === MAT.WATER || cellId === MAT.SALT_WATER || cellId === MAT.ALGAE;

    // Living creatures: heat stress, suffocation, drowning
    if (ent.kind === 'frog' || ent.kind === 'fish' || ent.kind === 'spider' || ent.kind === 'crab') {
      if ((cellTemp > 120 || cellTemp < -30 || cellId === MAT.FIRE || cellId === MAT.BLUE_FIRE) && rng.chance(0.06)) {
        entities.splice(idx, 1);
        continue;
      }
      if (rng.chance(0.25)) {
        // Radiation: creatures near uranium slowly die; a big pile is deadly.
        let rad = 0;
        for (let dy = -4; dy <= 4; dy++) {
          const yy = cy + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -4; dx <= 4; dx++) {
            const xx = cx + dx;
            if (xx >= 0 && xx < w && grid.type[yy * w + xx] === MAT.URANIUM) rad++;
          }
        }
        if (rad > 0 && rng.chance(Math.min(0.5, rad * 0.004))) {
          entities.splice(idx, 1);
          continue;
        }
      }
      if (ent.kind === 'fish' && !inWater && rng.chance(0.004)) {
        entities.splice(idx, 1);
        continue;
      }
      if (ent.kind === 'spider' && inWater && rng.chance(0.01)) {
        entities.splice(idx, 1);
        continue;
      }
    }

    if (ent.kind === 'firefly') {
      if (cellTemp > 80 || cellTemp < -10) {
        entities.splice(idx, 1);
        continue;
      }
      ent.vx += (rng.nextFloat() - 0.5) * 0.14;
      ent.vy += (rng.nextFloat() - 0.5) * 0.14;
      ent.vx *= 0.94;
      ent.vy *= 0.94;
    } else if (ent.kind === 'fish') {
      if (inWater) {
        if (rng.chance(0.04)) ent.dir *= -1;
        ent.vx += ent.dir * 0.06;
        ent.vy += (rng.nextFloat() - 0.5) * 0.08;
        ent.vx *= 0.92;
        ent.vy *= 0.9;
      } else {
        ent.vx += gx;
        ent.vy += gy;
        if (isSolidForEntity(grid, ent.x, ent.y + ent.radius) && rng.chance(0.1)) {
          ent.vy = -1.6;
          ent.vx = (rng.nextFloat() - 0.5) * 1.4;
        }
      }
    } else if (ent.kind === 'frog') {
      if (inWater) {
        ent.vx += (rng.nextFloat() - 0.5) * 0.18;
        ent.vy -= 0.06;
        if (rng.chance(0.008) && grid.type[ci] === MAT.WATER) {
          grid.setCell(cx, cy, MAT.FROGSPAWN, rng);
        }
      } else {
        ent.vx += gx;
        ent.vy += gy;
        const grounded = isSolidForEntity(grid, ent.x, ent.y + ent.radius + 0.5);
        if (grounded && rng.chance(0.03)) {
          ent.dir = rng.chance(0.5) ? -1 : 1;
          ent.vx = ent.dir * (1.1 + rng.nextFloat() * 0.7);
          ent.vy = -2.2 - rng.nextFloat() * 0.8;
        }
      }
    } else if (ent.kind === 'spider') {
      const nearSolid =
        isSolidForEntity(grid, ent.x + 3, ent.y) ||
        isSolidForEntity(grid, ent.x - 3, ent.y) ||
        isSolidForEntity(grid, ent.x, ent.y - 3) ||
        isSolidForEntity(grid, ent.x, ent.y + 3);
      if (nearSolid) {
        ent.vx += (rng.nextFloat() - 0.5) * 0.18;
        ent.vy += (rng.nextFloat() - 0.5) * 0.18;
        ent.vx *= 0.85;
        ent.vy *= 0.85;
        if (rng.chance(0.015) && grid.type[ci] === MAT.EMPTY) {
          grid.setCell(cx, cy, MAT.SILK_WEB, rng);
        }
      } else {
        ent.vx += gx * 0.7;
        ent.vy += gy * 0.7;
      }
    } else if (ent.kind === 'walker') {
      ent.vx += gx;
      ent.vy += gy;
      const grounded = isSolidForEntity(grid, ent.x, ent.y + ent.radius + 0.6);
      if (grounded) {
        ent.vx += ent.dir * 0.16;
        ent.vx = Math.max(-1.3, Math.min(1.3, ent.vx));
        if (isSolidForEntity(grid, ent.x + ent.dir * 4, ent.y)) {
          if (!isSolidForEntity(grid, ent.x + ent.dir * 4, ent.y - 4)) {
            ent.vy = -2.2;
          } else {
            ent.dir *= -1;
          }
        }
      }
      if (ent.timer % 20 === 0) {
        hooks.toggleSwitchAt(cx, cy, 3);
      }
    } else if (ent.kind === 'crab') {
      ent.vx += gx;
      ent.vy += gy;
      const grounded = isSolidForEntity(grid, ent.x, ent.y + ent.radius + 0.6);
      if (grounded) {
        if (rng.chance(0.025)) ent.dir *= -1;
        ent.vx += ent.dir * 0.22;
        ent.vx = Math.max(-1.4, Math.min(1.4, ent.vx));
        if (
          isSolidForEntity(grid, ent.x + ent.dir * 3.5, ent.y) &&
          !isSolidForEntity(grid, ent.x + ent.dir * 3.5, ent.y - 3)
        ) {
          ent.vy = -1.5;
        }
      }
    } else {
      ent.vx += gx;
      ent.vy += gy;
      if (inWater && ent.kind === 'crate') {
        ent.vy -= 0.28;
        ent.vx *= 0.92;
        ent.vy *= 0.88;
      }
      const belowY = Math.min(h - 1, Math.round(ent.y + ent.radius + 1));
      const belowId = grid.type[belowY * w + cx];
      if (belowId === MAT.CONVEYOR_R) ent.vx += 0.18;
      else if (belowId === MAT.CONVEYOR_L) ent.vx -= 0.18;
    }

    if (ent.vx > ENTITY_MAX_SPEED) ent.vx = ENTITY_MAX_SPEED;
    else if (ent.vx < -ENTITY_MAX_SPEED) ent.vx = -ENTITY_MAX_SPEED;
    if (ent.vy > ENTITY_MAX_SPEED) ent.vy = ENTITY_MAX_SPEED;
    else if (ent.vy < -ENTITY_MAX_SPEED) ent.vy = -ENTITY_MAX_SPEED;

    // Swept movement: advance in sub-cell steps so fast objects can't tunnel through thin walls
    {
      const dirX = ent.vx > 0 ? 1 : ent.vx < 0 ? -1 : 0;
      const stepsX = Math.max(1, Math.ceil(Math.abs(ent.vx) / 0.8));
      const dx = ent.vx / stepsX;
      for (let k = 0; k < stepsX; k++) {
        const nextX = ent.x + dx;
        if (isSolidForEntity(grid, nextX + dirX * ent.radius * 0.8, ent.y)) {
          ent.vx *= ent.kind === 'ball' ? -0.78 : -0.35;
          if (ent.kind === 'walker') ent.dir *= -1;
          break;
        }
        ent.x = Math.max(ent.radius, Math.min(w - ent.radius, nextX));
      }
      const dirY = ent.vy > 0 ? 1 : ent.vy < 0 ? -1 : 0;
      const stepsY = Math.max(1, Math.ceil(Math.abs(ent.vy) / 0.8));
      const dy = ent.vy / stepsY;
      for (let k = 0; k < stepsY; k++) {
        const nextY = ent.y + dy;
        if (isSolidForEntity(grid, ent.x, nextY + dirY * ent.radius * 0.8)) {
          if (Math.abs(ent.vy) > 0.6 && ent.kind === 'ball') {
            ent.vy *= -0.76;
          } else {
            ent.vy = 0;
          }
          ent.vx *= 0.9;
          break;
        }
        ent.y = Math.max(ent.radius, Math.min(h - ent.radius, nextY));
      }
    }

    ent.angle += ent.vx * 0.12;
  }
}

function sealedFromAir(grid: Grid, x: number, y: number): boolean {
  for (let d = 0; d < 4; d++) {
    const nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0);
    const ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0);
    if (!grid.inBounds(nx, ny)) continue;
    const n = grid.type[ny * grid.width + nx];
    if (n === MAT.EMPTY || n === MAT.FIRE || n === MAT.BLUE_FIRE || n === MAT.SMOKE || n === MAT.STEAM) return false;
  }
  return true;
}

/**
 * Executes one fixed simulation step across ordered passes:
 * 1. Prepare dirty chunks & clear per-tick flags in awake chunks
 * 2. Electronics solver (sparse active slots)
 * 3. Thermals & phase transitions (awake chunks)
 * 4. Cellular physics & exceptional reactions (awake chunks, bottom-to-top)
 * 5. Game of Life (awake chunks, every GOL_CADENCE_TICKS)
 * 6. Entities & creatures
 */

export function executeSimulationTick(
  grid: Grid,
  rng: XorShift32,
  electronics: ElectronicsSolver,
  tickCount: number,
  gravityAngle: number,
  hooks: StepHooks
): void {
  electronics.clearOverlays();
  grid.portalACount = 0;
  grid.portalBCount = 0;

  // Prepare chunk sleep state & clear per-tick flags ONLY inside awake chunks
  grid.beginTickChunks();

  // Collect portals only when portals may exist in the world
  if (grid.mayHavePortals) {
    for (let i = 0; i < grid.size; i++) {
      const id = grid.type[i];
      if (id === MAT.PORTAL_A || id === MAT.PORTAL_B) {
        grid.recordPortal(i, id);
      }
    }
    if (grid.portalACount === 0 && grid.portalBCount === 0) {
      grid.mayHavePortals = false;
    }
  }

  // 1. Electronics (Analogue, Digital & 8-Bit Buses)
  electronics.solve(grid, rng, tickCount, hooks);

  // 2. Thermal Diffusion & Phase Transitions
  stepThermals(grid, rng, hooks);

  // 3. Cellular Automata Physics & Reactions
  stepCells(grid, rng, tickCount, gravityAngle, hooks);

  // 4. Conway's Game of Life
  if (tickCount % GOL_CADENCE_TICKS === 0) {
    stepGameOfLife(grid);
  }

  // 5. Entities & Creatures
  stepEntities(grid, rng, gravityAngle, hooks);
  // 6. Weather
  const lived = hooks.entities.some((e) => e.body?.kind === 'human' && e.body.alive);
  const air = climate(grid, tickCount, lived);
  if (air.sky !== 'clear') precipitate(grid, rng, air.power);
  // a passing autumn storm only flashes; one the player calls up can set a tree alight
  if (air.storm && weatherMode(grid) === 'storm') {
    const strike = strikeAt(tickCount, grid.width);
    if (strike && strike.age === 0) lightningStrike(grid, rng, strike.x);
  }
  if (tickCount % 4 === 0) settleTrees(grid, rng);
  villageStep(hooks.entities, grid, rng, tickCount, hooks.spawnEntity);
}
