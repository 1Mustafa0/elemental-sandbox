/** With needs met, villagers chat, plant and raise a shared pavilion, and nobody comes to harm. */
import assert from 'node:assert/strict';
import { SandboxSimulation } from '../simulation';
import { PRESETS } from '../../data/presets';
import { HALL_ROWS, hallBuilt } from '../humanPurpose';
import { MAT } from '../../types/sandbox';

for (const size of ['medium', 'small'] as const) {
  const sim = new SandboxSimulation(size, 22, 0xabc123);
  sim.clear();
  PRESETS.find((p) => p.id === 'village')!.build(sim.width, sim.height, (x, y, id, t) => sim.setCell(x, y, id, t), (k, x, y) => sim.spawnEntity(k, x, y), (x, y, v) => sim.setCellData(x, y, v));
  let talked = false;
  for (let t = 1; t <= 30000; t++) {
    sim.step();
    talked ||= sim.entities.some((e) => e.body!.act === 'talk');
  }
  const people = sim.entities.map((e) => e.body!);
  assert.ok(people.every((b) => b.alive && b.health > 90), `${size}: everyone is well`);
  assert.ok(talked, `${size}: they chat`);
  const b = people.find((q) => q.hallX !== undefined)!;
  assert.equal(hallBuilt(sim.grid, b.hallX!, b.hallY!), HALL_ROWS, `${size}: pavilion finished`);
  for (const dx of [0, 5, 10]) assert.equal(sim.grid.type[(b.hallY! - 1) * sim.width + b.hallX! + dx], MAT.WOOD, `${size}: posts stand`);
  console.log('PASS', size, 'village life');
}
