/** Crafting: tools are made from gathered material, wood first and stone once it is understood. */
import assert from 'node:assert/strict';
import { SandboxSimulation } from '../simulation';
import { PRESETS } from '../../data/presets';
import { MAT } from '../../types/sandbox';

for (const size of ['medium', 'small'] as const) {
  const sim = new SandboxSimulation(size, 22, 0xabc123);
  sim.clear();
  PRESETS.find((p) => p.id === 'village')!.build(sim.width, sim.height, (x, y, id, t) => sim.setCell(x, y, id, t), (k, x, y) => sim.spawnEntity(k, x, y), (x, y, v) => sim.setCellData(x, y, v));
  const grown = () => sim.entities.filter((e) => e.body?.kind === 'human' && e.body.size === undefined).map((e) => e.body!);
  for (let t = 0; t < 30000; t++) sim.step();
  const kit = () => grown().map((b) => [b.axe ?? 0, b.hoe ?? 0, b.shovel ?? 0, b.pick ?? 0].join('')).join(' ');
  console.log(size, 'wood tools', kit());
  // someone who has only just grown up may still be making theirs
  assert.ok(grown().filter((b) => (b.axe ?? 0) === 0).length <= 1, `${size}: everyone has an axe`);
  assert.ok(grown().some((b) => b.hoe && b.shovel && b.pick), `${size}: full wooden kit`);

  // a heap of stone to work
  const floor = grown().find((b) => b.homeY !== undefined)!.homeY!;
  let pile = 0;
  for (let x = Math.floor(sim.width * 0.2); x < sim.width - 8 && pile < 150; x++) {
    if (grown().some((b) => b.home !== undefined && x > b.home - 4 && x < b.home + 21)) continue;
    if (sim.grid.type[(floor - 1) * sim.width + x] !== MAT.EMPTY) continue;
    for (let y = floor - 3; y < floor; y++, pile++) sim.setCell(x, y, MAT.STONE);
  }
  for (let t = 0; t < 30000; t++) sim.step();
  console.log(size, 'stone tools', kit(), 'health', grown().map((b) => b.health | 0).join(), 'pile', pile);
  assert.ok(grown().some((b) => b.axe === 2 || b.pick === 2), `${size}: stone tools`);
  assert.ok(grown().every((b) => b.alive && b.health > 70), `${size}: everyone is well`);
}
console.log('PASS phase13');
