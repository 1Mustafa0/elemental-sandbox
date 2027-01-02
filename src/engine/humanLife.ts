/** A person's everyday life: thirst, hunger and tiredness, and what they do about them. This file runs the goal in hand; choosing it is in humanDecide. */
import { morning, provisions } from './household';
import { type Axes, type Goal, type Task, give, practise, workBeat } from './humanBasics';
import { BUCKET_CELLS, DRINK_CELLS, WATERING_CELLS, canWalk, drawWater, fellTree, floorOf, inColumn, isDrink, isFood, isStone, isTimber, seek, standingAt, takeLogs, throwWater } from './humanGround';
import { BodyState, Entity, MAT } from '../types/sandbox';
import { DOOR_X, HOUSE_COST, isDoor } from './humanHouse';
import { Grid } from './grid';
import { SOLVE_BEAT, cutWay, obstacle } from './humanSolve';
import { XorShift32 } from './rng';
import { attendFuneral } from './humanBurial';
import { buildingGoals } from './humanWorkGoals';
import { careGoals } from './humanCareGoals';
import { decide } from './humanDecide';
import { doFarm, isFarmGoal } from './humanFarm';
import { doPurpose, feelWants, isPurpose } from './humanPurpose';
import { earthLoad, stoneLoad, tier, woodLoad } from './humanTools';
import { goWithout, patientOf } from './humanSurvival';
import { isExpert } from './employment';
import { known , has } from './techTree';
import { miningGoals } from './humanMineGoals';
import { storeOf } from './humanTown';

export { type Craft, type Goal, practise, workBeat } from './humanBasics';
export { canWalk, drawWater, floorOf, isPassablePlant, isTimber, seek, takeLogs } from './humanGround';
export { DOOR_X, HOUSE_COST, RENOVATION, brokenRow, buildingPlot, houseRow, isDoorway, raiseRow } from './humanHouse';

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
  // getting up from their own bed in the daytime: breakfast, and something to take along
  if (b.abed && b.goal !== 'sleep') {
    b.abed = false;
    if (!b.night) morning(storeOf(grid), b);
  }
  const goal = b.goal as Goal | undefined;
  if (!goal || b.to === undefined) {
    // between one job and the next, stand a moment rather than stride off and have to come back
    if (b.alarm === undefined && !b.submerged && (b.idle = (b.idle ?? 0) + 1) < 45) return 'stay';
    return 'free';
  }
  b.idle = 0;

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
    if (atHome) b.abed = true;
    if (!b.chilled && !b.storm && b.alarm === undefined) b.goal = undefined;
    return 'stay';
  }
  if (goal === 'feast') {
    if (!storeOf(grid).feast) b.goal = undefined;
    else b.act = 'cheer';
    return 'stay';
  }
  // care and looking are counted tick by tick, not by the beat of a work stroke
  if (goal === 'heal' || goal === 'cure' || goal === 'post' || goal === 'watch') {
    b.act = undefined;
    return careGoals({ ent, b, grid, rng, people, x, y, p, beat, goal } as Task)!;
  }
  b.act = goal === 'sleep' ? 'sleep' : 'work';

  if (goal === 'sleep') {
    b.indoors = atHome;
    if (atHome) b.abed = true;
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
  const task = { ent, b, grid, rng, people, x, y, p, beat, goal } as Task;
  const buildingGoalsDone = buildingGoals(task);
  if (buildingGoalsDone) return buildingGoalsDone;
  const miningGoalsDone = miningGoals(task);
  if (miningGoalsDone) return miningGoalsDone;
  const careGoalsDone = careGoals(task);
  if (careGoalsDone) return careGoalsDone;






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
  // thirst comes on faster than hunger; a sleeper uses up little of either
  const spent = b.act === 'sleep' ? 0.35 : 1;
  b.thirst = Math.min(100, (b.thirst ?? 20 + ((ent.id * 29) % 30)) + 0.008 * own * spent * (b.hot ? 1.25 : 1));
  b.hunger = Math.min(100, (b.hunger ?? 15 + ((ent.id * 53) % 30)) + 0.006 * own * spent);
  provisions(b);
  if (b.act !== 'sleep') b.tired = Math.min(100, (b.tired ?? (ent.id * 17) % 25) + 0.0045 * own * (has(storeOf(grid), 'electricity') ? 0.8 : 1));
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
