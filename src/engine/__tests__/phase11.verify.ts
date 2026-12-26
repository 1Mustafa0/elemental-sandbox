/** Invention: the village meets problems and thinks of answers, then uses them. */
import assert from 'node:assert/strict';
import { SandboxSimulation } from '../simulation';
import { PRESETS } from '../../data/presets';
import { MAT } from '../../types/sandbox';
import { FIREBREAK, TOOLS, WELL, WELL_ROWS } from '../humanInvent';

for (const size of ['medium', 'small'] as const) {
  const sim = new SandboxSimulation(size, 22, 0xabc123);
  sim.clear();
  PRESETS.find((p) => p.id === 'village')!.build(sim.width, sim.height, (x, y, id, t) => sim.setCell(x, y, id, t), (k, x, y) => sim.spawnEntity(k, x, y), (x, y, v) => sim.setCellData(x, y, v));
  const bodies = () => sim.entities.filter((e) => e.body?.kind === 'human').map((e) => e.body!);
  const knows = () => bodies().reduce((n, b) => n | (b.knows ?? 0), 0);
  for (let t = 0; t < 40000; t++) sim.step();
  const well = bodies().find((b) => b.wellX !== undefined && !b.fireWell);
  let water = 0;
  if (well) for (let y = well.wellY! - 3; y < well.wellY!; y++) for (let x = well.wellX! + 1; x < well.wellX! + 5; x++) if (sim.grid.type[y * sim.width + x] === MAT.WATER) water++;
  console.log(size, 'knows', knows(), 'well', well?.wellX, well?.wellRows, 'water', water, 'health', bodies().map((b) => b.health | 0).join());
  assert.ok(knows() & TOOLS, `${size}: tools`);
  assert.ok(knows() & WELL, `${size}: well idea`);
  assert.equal(well?.wellRows, WELL_ROWS, `${size}: well built`);
  assert.ok(water >= 4, `${size}: well holds water`);

  // a fire teaches them to keep growth away from the houses (on a dry day)
  sim.weather = 'clear';
  const b = bodies().find((q) => q.size === undefined && q.home !== undefined)!;
  for (let x = b.home! - 5; x < b.home! - 2; x++) sim.setCell(x, b.homeY! - 1, MAT.FIRE);
  for (let t = 0; t < 12000; t++) sim.step();
  console.log(size, 'knows', knows(), 'health', bodies().map((q) => q.health | 0).join());
  assert.ok(knows() & FIREBREAK, `${size}: firebreak`);
  assert.ok(bodies().every((q) => q.alive && q.health > 70), `${size}: everyone is well`);
}
console.log('PASS phase11');
