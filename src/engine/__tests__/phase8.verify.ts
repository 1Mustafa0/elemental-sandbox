/** A tap keeps delivering to both sides, a sealed one does not, and drinking uses water up. */
import assert from 'node:assert/strict';
import { SandboxSimulation } from '../simulation';
import { PRESETS } from '../../data/presets';
import { MAT } from '../../types/sandbox';

const water = (sim: SandboxSimulation, side = (_x: number) => true) => {
  let n = 0;
  for (let i = 0; i < sim.grid.size; i++) if (sim.grid.type[i] === MAT.WATER && side(i % sim.width)) n++;
  return n;
};
function tap(y: number, radius: number) {
  const sim = new SandboxSimulation('medium', 22, 5);
  sim.clear();
  for (let x = 0; x < sim.width; x++) for (let cy = 120; cy < 160; cy++) sim.setCell(x, cy, MAT.STONE);
  sim.paintBrush(120, y, radius, MAT.WATER, true);
  for (let t = 0; t < 900; t++) sim.step();
  return sim;
}

{
  const sim = tap(119, 0);
  const left = water(sim, (x) => x < 120);
  const right = water(sim, (x) => x > 120);
  assert.ok(left > 50 && right > 50, `keeps flowing (${left}/${right})`);
  assert.ok(Math.abs(left - right) < (left + right) * 0.2, `no favourite side (${left}/${right})`);
  console.log('PASS a tap on the floor floods both ways');
}
assert.equal(water(tap(135, 2)), 0, 'a tap sealed in rock has nowhere to go');
console.log('PASS a sealed tap stays dry');

{
  const sim = new SandboxSimulation('medium', 22, 0xabc123);
  sim.clear();
  PRESETS.find((p) => p.id === 'village')!.build(sim.width, sim.height, (x, y, id, t) => sim.setCell(x, y, id, t), (k, x, y) => sim.spawnEntity(k, x, y), (x, y, v) => sim.setCellData(x, y, v));
  // the pool itself lies below ground level; a well the villagers build is not counted
  const pool = () => sim.grid.type.reduce((n, id, i) => n + (id === MAT.WATER && i / sim.width >= 118 ? 1 : 0), 0);
  const before = pool();
  for (let t = 0; t < 18000; t++) sim.step();
  const after = pool();
  assert.ok(after < before - 10, `the pool drops (${before} to ${after})`);
  assert.ok(sim.entities.every((e) => e.body!.alive && e.body!.health > 90), 'and they are well');
  console.log('PASS drinking lowers the pool', before, after);
}

{
  const sim = new SandboxSimulation('medium', 22, 5);
  sim.clear();
  for (let x = 0; x < sim.width; x++) for (let y = 120; y < 160; y++) sim.setCell(x, y, MAT.STONE);
  for (let y = 100; y < 120; y++) {
    sim.setCell(100, y, MAT.STONE);
    sim.setCell(140, y, MAT.STONE);
  }
  sim.paintBrush(120, 115, 0, MAT.WATER, true);
  for (let t = 0; t < 6000; t++) sim.step();
  const tank = water(sim, (x) => x > 100 && x < 140);
  assert.ok(tank > 39 * 15, `rises well above the tap (${tank})`);
  assert.ok(water(sim, (x) => x < 100 || x > 140) > 100, 'and spills over the walls');
  console.log('PASS a tap keeps running under water');
}
