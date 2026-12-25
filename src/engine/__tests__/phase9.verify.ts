/** A village that keeps what it built: mends damage, meets at the pavilion and teaches. */
import assert from 'node:assert/strict';
import { SandboxSimulation } from '../simulation';
import { PRESETS } from '../../data/presets';
import { HALL_ROWS, hallBuilt } from '../humanPurpose';
import { MAT } from '../../types/sandbox';

for (const size of ['medium', 'small'] as const) {
  const sim = new SandboxSimulation(size, 22, 0xabc123);
  sim.clear();
  PRESETS.find((p) => p.id === 'village')!.build(sim.width, sim.height, (x, y, id, t) => sim.setCell(x, y, id, t), (k, x, y) => sim.spawnEntity(k, x, y), (x, y, v) => sim.setCellData(x, y, v));
  const run = (ticks: number, each?: () => void) => {
    for (let t = 0; t < ticks; t++) {
      sim.step();
      each?.();
    }
  };
  run(30000);
  const people = sim.entities.map((e) => e.body!);
  const owner = people[0];
  const house = () => {
    let n = 0;
    for (let y = owner.homeY! - 19; y < owner.homeY!; y++)
      for (let x = owner.home!; x < owner.home! + 17; x++) if (sim.grid.type[y * sim.width + x] === MAT.WOOD) n++;
    return n;
  };
  const whole = house();
  for (let y = owner.homeY! - 19; y < owner.homeY! - 12; y++)
    for (let x = owner.home! - 2; x < owner.home! + 19; x++) sim.setCell(x, y, MAT.EMPTY);
  assert.ok(house() < whole - 40, `${size}: roof knocked off`);
  let atHall = false;
  let taught = false;
  console.log(size, "skills", people.map((q) => `${q.craft! | 0}/${q.green! | 0}`).join());
  run(30000, () => {
    taught ||= people.some((b) => b.teaching);
    atHall ||= people.filter((b) => b.act === 'talk' && b.hallX !== undefined && Math.abs(b.pts[2].x - b.hallX - 5) < 9).length >= 2;
  });
  assert.equal(house(), whole, `${size}: roof mended`);
  assert.ok(atHall, `${size}: they meet at the pavilion`);
  assert.ok(taught, `${size}: skill is passed on`);
  assert.ok(people.every((b) => b.alive && b.health > 90), `${size}: everyone is well`);
  const b = people.find((q) => q.hallX !== undefined)!;
  assert.equal(hallBuilt(sim.grid, b.hallX!, b.hallY!), HALL_ROWS);
  console.log('PASS', size, 'mends, meets and teaches; skills', people.map((q) => `${q.craft! | 0}/${q.green! | 0}`).join());
}
