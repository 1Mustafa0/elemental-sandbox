/** Raw materials are dug and carried home, and the village climbs its tree of skills. */
import assert from 'node:assert/strict';
import { SandboxSimulation } from '../simulation';
import { PRESETS } from '../../data/presets';
import { MAT } from '../../types/sandbox';
import { storeOf } from '../humanTown';
import { TREE, learn, nextTech } from '../techTree';

{
  // the tree itself: order is respected, and what cannot be had is passed over
  const s = { mats: { wood: 999, stone: 999, clay: 999, coal: 999, copper: 999, iron: 999 }, tech: [] as string[], need: 'none' } as never as ReturnType<typeof storeOf>;
  const order: string[] = [];
  for (let k = 0; k < TREE.length; k++) order.push(...learn(s).map((t) => t.id));
  assert.equal(order.length, TREE.length);
  for (const t of TREE) for (const n of t.needs) assert.ok(order.indexOf(n) < order.indexOf(t.id), `${n} before ${t.id}`);
  const poor = { mats: {}, tech: ['fire', 'stonework', 'baskets'], need: 'none' } as never as ReturnType<typeof storeOf>;
  assert.equal(nextTech(poor, 'Spring', (r) => r !== 'clay')?.id, 'herbs', 'no clay: take the other branch');
}

const sim = new SandboxSimulation('medium', 22, 0xabc123);
sim.clear();
PRESETS.find((p) => p.id === 'village')!.build(sim.width, sim.height, (x, y, id, t) => sim.setCell(x, y, id, t), (k, x, y) => sim.spawnEntity(k, x, y), (x, y, v) => sim.setCellData(x, y, v));
const count = (id: number) => sim.grid.type.reduce((n, v) => n + (v === id ? 1 : 0), 0);
for (let t = 0; t < 12000; t++) sim.step();
// seams laid near the houses, on whatever open ground there is
const floor = sim.entities.find((e) => e.body?.homeY !== undefined)!.body!.homeY!;
const seams = [MAT.CLAY, MAT.COAL, MAT.COPPER_ORE, MAT.IRON_ORE];
let x = 50;
for (const id of seams) {
  let placed = 0;
  for (; x < sim.width - 2 && placed < 8; x++) {
    if (sim.grid.type[(floor - 1) * sim.width + x] !== MAT.EMPTY) continue;
    sim.setCell(x, floor - 1, id);
    sim.setCell(x, floor - 2, id);
    placed++;
  }
  x += 3;
}
const before = seams.map(count);
for (let t = 0; t < 150000; t++) sim.step();
const store = storeOf(sim.grid);
console.log('dug', seams.map((id, i) => before[i] - count(id)).join(), 'learned', store.tech?.join(), 'mats', JSON.stringify(store.mats), 'health', sim.entities.filter((e) => e.body?.alive).map((e) => e.body!.health | 0).join());
assert.ok(before.some((n, i) => count(seams[i]) < n), 'seams are dug');
assert.ok(store.tech?.includes('iron'), 'the village reaches iron');
const slot = sim.serialize('a', '1');
const tech = store.tech!.join();
sim.clear();
sim.deserialize(slot);
assert.equal(storeOf(sim.grid).tech?.join(), tech, 'what was learned survives saving');
console.log('PASS phase15');
