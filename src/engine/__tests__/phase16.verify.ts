/** The full village map: homes, farm, forest, a footbridge and the mine all work together. */
import assert from 'node:assert/strict';
import { SandboxSimulation } from '../simulation';
import { PRESETS } from '../../data/presets';
import { MAT } from '../../types/sandbox';
import { storeOf } from '../humanTown';

const sim = new SandboxSimulation('medium', 22, 0xabc123);
const preset = PRESETS.find((p) => p.id === 'village')!;
sim.resizeDims(preset.size!.w, preset.size!.h);
sim.clear();
const view = preset.build(sim.width, sim.height, (x, y, id, t) => sim.setCell(x, y, id, t), (k, x, y) => sim.spawnEntity(k, x, y), (x, y, v) => sim.setCellData(x, y, v))!;
sim.scene = view.scene;
Object.assign(storeOf(sim.grid), structuredClone(view.plan));
const count = (id: number) => sim.grid.type.reduce((n, v) => n + (v === id ? 1 : 0), 0);
const seams = [MAT.CLAY, MAT.COAL, MAT.COPPER_ORE, MAT.IRON_ORE, MAT.WHEAT];
const before = seams.map(count);
let farthest = 0;
for (let t = 0; t < 250000; t++) {
  sim.step();
  if (t % 100 === 0) for (const e of sim.entities) if (e.body?.alive) farthest = Math.max(farthest, e.body.pts[2].x);
  if (t % 25000 === 24999) {
    const s = storeOf(sim.grid);
    console.log(t + 1, 'seams', seams.map(count).join(), 'tech', s.tech?.join(), 'need', s.need, 'mill', s.mill?.rows, 'food', s.food, 'farthest', farthest | 0,
      'people', sim.entities.filter((e) => e.body?.alive).map((e) => `${e.body!.health | 0}@${e.body!.pts[2].x | 0},${e.body!.pts[2].y | 0}`).join(' '));
  }
}
const store = storeOf(sim.grid);
assert.ok(seams.slice(0, 4).some((id, i) => count(id) < before[i]), 'seams are dug');
assert.ok(store.tech?.includes('iron'), 'the village reaches iron');
assert.ok((store.mill?.rows ?? 0) >= 21, 'the windmill is built where planned');
for (const e of sim.entities) if (e.body?.home !== undefined) assert.ok(e.body.home + 18 < 399 || e.body.home > 417, 'no house on the bridge');
const slot = sim.serialize('a', '1');
sim.clear();
sim.deserialize(slot);
assert.deepEqual(sim.scene, view.scene, 'scenery survives saving');
console.log('PASS phase16');
