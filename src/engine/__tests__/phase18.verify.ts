/** Water poured among trees runs round the trunks and settles level instead of standing in columns. */
import assert from 'node:assert/strict';
import { SandboxSimulation } from '../simulation';
import { MAT } from '../../types/sandbox';
import { PART } from '../plantShape';

const sim = new SandboxSimulation('small', 22, 5);
sim.clear();
const floor = 90;
for (let x = 0; x < sim.width; x++) for (let y = floor; y < sim.height; y++) sim.setCell(x, y, MAT.STONE);
for (const x0 of [40, 60, 80]) {
  for (let y = floor - 30; y < floor; y++) for (let x = x0; x < x0 + 2; x++) {
    sim.setCell(x, y, MAT.TREE);
    sim.setCellData(x, y, x === x0 ? PART.STEM : PART.SIDE);
  }
}
// pour between two trunks
for (let y = floor - 28; y < floor; y++) for (let x = 43; x < 59; x++) sim.setCell(x, y, MAT.WATER);
const poured = sim.grid.type.filter((t) => t === MAT.WATER).length;
for (let t = 0; t < 1500; t++) sim.step();
let top = floor;
let beyond = 0;
for (let i = 0; i < sim.grid.type.length; i++) {
  if (sim.grid.type[i] !== MAT.WATER) continue;
  top = Math.min(top, (i / sim.width) | 0);
  const x = i % sim.width;
  if (x < 40 || x > 81) beyond++;
}
const left = sim.grid.type.filter((t) => t === MAT.WATER).length;
console.log('water', poured, '->', left, 'highest row above floor', floor - top, 'beyond the outer trunks', beyond);
assert.ok(floor - top <= 8, 'no standing column');
assert.ok(beyond > 0, 'it has passed the trunks');
assert.ok(left > poured * 0.6, 'the water is not lost');
console.log('PASS phase18');
