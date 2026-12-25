/** Fire that stands between the villagers and their water, and fire with no water at all. */
import assert from 'node:assert/strict';
import { SandboxSimulation } from '../simulation';
import { PRESETS } from '../../data/presets';
import { MAT } from '../../types/sandbox';

for (const size of ['medium', 'small'] as const) {
  for (const scene of ['between', 'dry'] as const) {
    const sim = new SandboxSimulation(size, 22, 0xabc123);
    sim.clear();
    PRESETS.find((p) => p.id === 'village')!.build(sim.width, sim.height, (x, y, id, t) => sim.setCell(x, y, id, t), (k, x, y) => sim.spawnEntity(k, x, y), (x, y, v) => sim.setCellData(x, y, v));
    for (let t = 0; t < 14000; t++) sim.step();
    const bodies = () => sim.entities.filter((e) => e.body?.kind === 'human').map((e) => e.body!);
    const floor = bodies().find((b) => b.homeY !== undefined)!.homeY!;
    const left = Math.min(...bodies().filter((b) => b.home !== undefined).map((b) => b.home!));
    if (scene === 'dry') {
      for (let i = 0; i < sim.grid.size; i++) {
        if (sim.grid.data[i] === 201 || sim.grid.data[i] === 202) sim.grid.data[i] = 0;
        if (sim.grid.type[i] === MAT.WATER) sim.setCell(i % sim.width, (i / sim.width) | 0, MAT.EMPTY);
      }
    }
    // a burning stack of timber on the pool side of the nearest house
    const at = left - 9;
    for (let y = floor - 3; y < floor; y++) for (let x = at; x < at + 4; x++) sim.setCell(x, y, MAT.WOOD);
    for (let x = at; x < at + 4; x++) sim.setCell(x, floor - 4, MAT.FIRE);
    const fires = () => sim.grid.type.reduce((n, id) => n + (id === MAT.FIRE ? 1 : 0), 0);
    let out = -1, dug = false, carried = 0;
    for (let t = 0; t < 4000; t++) {
      if (t < 300 && t % 10 === 0) sim.setCell(at + 1, floor - 4, MAT.FIRE);
      sim.step();
      dug ||= bodies().some((b) => b.goal === 'dig');
      carried = Math.max(carried, bodies().filter((b) => b.goal === 'douse').length);
      if (t > 300 && out < 0 && fires() === 0) out = t;
    }
    console.log(size, scene, 'out at', out, 'dug', dug, 'fighters', carried, 'health', bodies().map((b) => b.health | 0).join(), 'at', left);
    assert.ok(out > 0, `${size} ${scene}: fire out`);
    assert.ok(carried > 0, `${size} ${scene}: someone fights it`);
    if (scene === 'dry') assert.ok(dug, `${size}: earth is used when there is no water`);
    assert.ok(bodies().every((b) => b.alive && b.health > 50), `${size} ${scene}: nobody badly hurt`);
  }
}
console.log('PASS phase12');
