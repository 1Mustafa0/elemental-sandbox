/** Carrying out the goals of building and repair. */
import { AGES, ageOf } from './techTree';
import { HOUSE_COST, RENOVATION, brokenRow, buildingPlot, faceRow, homesOf, houseRow, material, ownerOf, raiseRow, timberWallRow } from './humanHouse';
import { MAT, type MatId } from '../types/sandbox';
import { type Outcome, type Task, practise, workBeat } from './humanBasics';
import { isTinder } from './humanGround';
import { layPlank, nextPlank, storeOf } from './humanTown';
import { mendJob, mendStroke } from './humanCollapse';
import { onSite, wantsWork } from './humanWorks';
import { heightAt, plantSapling } from './forestry';
import { orderStroke } from './humanChief';

export function buildingGoals(task: Task): Outcome | undefined {
  const { ent, b, grid, rng, people, y, beat, goal } = task;
  if (goal === 'raise') {
    if (!storeOf(grid).works?.some((w) => wantsWork(w) && onSite(w, b.to))) b.goal = undefined;
    else b.act = 'work';
    return 'stay';
  }
  if (goal === 'forest') {
    const farm = storeOf(grid).grove;
    const spot = farm?.spots.find((s) => Math.abs(s - 2 - b.to) <= 1);
    if (!farm || spot === undefined || heightAt(grid, farm, spot)) {
      b.goal = undefined;
      return 'stay';
    }
    b.act = 'work';
    if (beat % workBeat(b, 'green', 24) === 0) {
      plantSapling(grid, rng, farm, spot);
      practise(b, 'green', 0.2);
      b.goal = undefined;
    }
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
}
