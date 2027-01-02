/** Carrying out the goals of health, warmth, food and crafts. */
import { scoop, stow } from './loose';
import { atTap, pumped } from './waterworks';
import { JAR } from './household';
import { drawWater } from './humanGround';
import { COST, tier } from './humanTools';
import { HOUSE_COST, brokenRow, buildingPlot, claimed, houseRow } from './humanHouse';
import { LOG_BURNS, patientOf, tend } from './humanSurvival';
import { MAT } from '../types/sandbox';
import { type Outcome, type Task, give, practise } from './humanBasics';
import { STORE_LIMIT, storeOf } from './humanTown';
import { WELL_ROWS, wellRow } from './humanInvent';
import { built as builtWork, foodRoom } from './techTree';
import { fishable, pickFruit, catchFish, fishNear } from './forage';

export function careGoals(task: Task): Outcome | undefined {
  const { ent, b, grid, rng, people, x, y, goal } = task;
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
  if (goal === 'rope') {
    // braced at the edge until their neighbour is up
    b.act = 'work';
    return 'stay';
  }
  if (goal === 'draw') {
    for (let r = 0; r <= 5 && !b.pail; r++) b.pail = drawWater(grid, b.to! + r, y, 1) > 0 || drawWater(grid, b.to! - r, y, 1) > 0;
    b.goal = undefined;
    return 'stay';
  }
  if (goal === 'pour') {
    if (b.pail && b.home !== undefined) (storeOf(grid).jars ??= {})[b.home] = JAR;
    b.pail = false;
    if (pumped(storeOf(grid))) atTap(b);
    b.goal = undefined;
    return 'stay';
  }
  if (goal === 'swat' || goal === 'catch') {
    b.strike = goal;
    b.act = 'work';
    b.goal = undefined;
    return 'stay';
  }
  if (goal === 'watch') {
    // a good long look, then on with the day
    if ((b.watched = (b.watched ?? 0) + 1) > (b.size === undefined ? 100 : 240)) {
      b.watched = -3000;
      b.goal = undefined;
    }
    return 'stay';
  }
  if (goal === 'gather') {
    scoop(grid, b, b.to!, y);
    b.goal = undefined;
    return 'stay';
  }
  if (goal === 'stow') {
    stow(storeOf(grid), b);
    b.goal = undefined;
    return 'stay';
  }
  if (goal === 'cure') {
    // lying up at the hospital mends even before the doctor gets to them
    b.health = Math.min(100, b.health + 0.02);
    if (b.health >= 85) b.goal = undefined;
    return 'stay';
  }
  if (goal === 'post') {
    // at their bench: a spell of work, then a breather
    if (!b.healer && (ent.timer + ent.id * 97) % 400 < 240) b.act = 'work';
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
  if (goal === 'forage' || goal === 'fish') {
    let got = 0;
    if (goal === 'forage') {
      if (pickFruit(grid, b.to)) got = 2;
      else b.goal = undefined;
    } else if (fishNear(grid, people, b.to)) {
      // a fish that can be seen is a better catch than feeling about in the pond
      if (rng.nextFloat() < 0.35 && catchFish(grid, people, b.to)) got = 3;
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
}
