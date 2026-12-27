/** Someone who is walled off, or has fallen into a pit, makes their own way out. */
import assert from 'node:assert/strict';
import { SandboxSimulation } from '../simulation';
import { MAT } from '../../types/sandbox';
import { canCut } from '../humanSolve';

const FLOOR = 100;
for (const scene of ['wall', 'pit', 'unbreakable'] as const) {
  const sim = new SandboxSimulation('medium', 22, 0xabc123);
  sim.clear();
  for (let x = 0; x < sim.width; x++) for (let y = FLOOR; y < sim.height; y++) sim.setCell(x, y, MAT.SOIL);
  const water = (x0: number) => { for (let x = x0; x < x0 + 8; x++) for (let y = FLOOR; y < FLOOR + 4; y++) sim.setCell(x, y, MAT.WATER); for (let x = x0 - 1; x < x0 + 9; x++) sim.setCell(x, FLOOR + 4, MAT.STONE); for (let y = FLOOR; y < FLOOR + 5; y++) { sim.setCell(x0 - 1, y, MAT.STONE); sim.setCell(x0 + 8, y, MAT.STONE); } };
  water(110);
  let start = 60;
  if (scene === 'wall') for (let x = 80; x < 84; x++) for (let y = FLOOR - 14; y < FLOOR; y++) sim.setCell(x, y, MAT.STONE);
  if (scene === 'pit') for (let x = 54; x < 68; x++) for (let y = FLOOR; y < FLOOR + 14; y++) sim.setCell(x, y, MAT.EMPTY);
  if (scene === 'unbreakable') for (let x = 80; x < 84; x++) for (let y = FLOOR - 14; y < FLOOR; y++) sim.setCell(x, y, MAT.WALL);
  sim.spawnEntity('walker', start, scene === 'pit' ? FLOOR + 6 : FLOOR - 7);
  const e = sim.entities.find((v) => v.body?.kind === 'human')!;
  const b = e.body!;
  // a known street level, as for someone with a home
  b.homeY = FLOOR;
  let reached = -1;
  for (let t = 0; t < 12000; t++) {
    b.thirst = Math.max(b.thirst ?? 0, 80);
    b.hunger = 0;
    b.tired = 0;
    const before = b.thirst;
    sim.step();
    if (b.thirst! < before - 5) { reached = t; break; }
  }
  console.log(scene, 'drank at', reached, 'x', b.pts[2].x | 0, 'y', b.pts[2].y | 0);
  assert.equal(reached >= 0, scene !== 'unbreakable', scene);
}
{
  // a wall that holds water back is never opened
  const sim = new SandboxSimulation('medium', 22, 1);
  sim.clear();
  sim.setCell(80, 90, MAT.STONE);
  sim.setCell(81, 90, MAT.WATER);
  assert.equal(canCut(sim.grid, 80, 90), false);
}
console.log('PASS phase21');
