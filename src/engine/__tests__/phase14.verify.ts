/** Town life: nights at home, a store that is filled, trades, and a bridge over a trench. */
import assert from 'node:assert/strict';
import { SandboxSimulation } from '../simulation';
import { PRESETS } from '../../data/presets';
import { PART } from '../plantShape';
import { MAT } from '../../types/sandbox';
import { DAY_TICKS, NIGHT_TICKS, storeOf } from '../humanTown';

const village = (size: 'medium' | 'small') => {
  const sim = new SandboxSimulation(size, 22, 0xabc123);
  sim.clear();
  PRESETS.find((p) => p.id === 'village')!.build(sim.width, sim.height, (x, y, id, t) => sim.setCell(x, y, id, t), (k, x, y) => sim.spawnEntity(k, x, y), (x, y, v) => sim.setCellData(x, y, v));
  return sim;
};
const bodies = (sim: SandboxSimulation) => sim.entities.filter((e) => e.body?.kind === 'human').map((e) => e.body!);

for (const size of ['medium', 'small'] as const) {
  const sim = village(size);
  const day = DAY_TICKS + NIGHT_TICKS;
  let abedNight = 0, abedDay = 0, stored = 0;
  for (let t = 0; t < day * 5; t++) {
    sim.step();
    const s = storeOf(sim.grid);
    stored = Math.max(stored, s.wood + s.stone + s.food);
    if (t % day === DAY_TICKS + 2400) abedNight = Math.max(abedNight, bodies(sim).filter((b) => b.indoors).length);
    if (t % day === 5000) abedDay = bodies(sim).filter((b) => b.indoors).length;
  }
  const jobs = new Set(bodies(sim).map((b) => b.job).filter(Boolean));
  console.log(size, 'abed night', abedNight, 'day', abedDay, 'stored', stored, 'jobs', [...jobs].join(), 'health', bodies(sim).map((b) => b.health | 0).join());
  assert.ok(abedNight >= 4 && abedDay <= 2, `${size}: they sleep by night`);
  assert.ok(stored >= 5, `${size}: the store is used`);
  assert.equal(jobs.size, 4, `${size}: every trade is taken up`);
  assert.ok(bodies(sim).every((b) => b.alive && b.health > 70), `${size}: everyone is well`);

  // the store travels with a saved world
  const slot = sim.serialize('a', '1');
  const before = storeOf(sim.grid).wood;
  sim.clear();
  assert.equal(storeOf(sim.grid).wood, 0);
  sim.deserialize(slot);
  assert.equal(storeOf(sim.grid).wood, before, 'store survives saving');
}

{
  // a deep trench between the pool and the houses
  const sim = village('medium');
  for (let t = 0; t < 9000; t++) sim.step();
  const floor = bodies(sim).find((b) => b.homeY !== undefined)!.homeY!;
  // (clear of the well the villagers put up beside the pool)
  const x0 = 80, x1 = 90;
  // dig while everyone is on the house side, where the timber is: nobody falls in or is cut off
  for (let t = 0; t < 40000 && bodies(sim).some((b) => b.pts[2].x < x1 + 5); t++) sim.step();
  for (let y = floor - 3; y < floor + 14; y++) for (let x = x0; x <= x1; x++) sim.setCell(x, y, MAT.EMPTY);
  for (let x = x0; x <= x1; x++) sim.setCell(x, floor + 14, MAT.STONE);
  let planks = 0;
  for (let t = 0; t < 30000 && planks < x1 - x0 + 1; t++) {
    sim.step();
    if (t % 100 === 0) planks = Array.from({ length: x1 - x0 + 1 }, (_, k) => sim.grid.seed[floor * sim.width + x0 + k]).filter((d) => d === PART.PLANK).length;
  }
  console.log('bridge planks', planks, 'health', bodies(sim).map((b) => b.health | 0).join(), 'x', bodies(sim).map((b) => b.pts[2].x | 0).join());
  assert.equal(planks, x1 - x0 + 1, 'the trench is bridged');
}
console.log('PASS phase14');
