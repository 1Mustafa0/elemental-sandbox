/** A growing village: people go indoors, build in stone when there is stone, have children, and meet an emergency. */
import assert from 'node:assert/strict';
import { SandboxSimulation } from '../simulation';
import { PRESETS } from '../../data/presets';
import { MAT } from '../../types/sandbox';

for (const size of ['medium', 'small'] as const) {
  const sim = new SandboxSimulation(size, 22, 0xabc123);
  sim.clear();
  PRESETS.find((p) => p.id === 'village')!.build(sim.width, sim.height, (x, y, id, t) => sim.setCell(x, y, id, t), (k, x, y) => sim.spawnEntity(k, x, y), (x, y, v) => sim.setCellData(x, y, v));
  const bodies = () => sim.entities.filter((e) => e.body?.kind === 'human').map((e) => e.body!);
  let indoors = false;
  const run = (ticks: number, each?: () => void) => {
    for (let t = 0; t < ticks; t++) {
      sim.step();
      indoors ||= bodies().some((b) => b.indoors);
      each?.();
    }
  };
  const start = bodies().length;
  let kids = 0;
  run(40000, () => { kids = Math.max(kids, bodies().filter((b) => b.size !== undefined).length); });
  console.log(size, 'people', bodies().length, 'kids at once', kids, 'indoors', indoors, 'health', bodies().map((b) => b.health | 0).join());
  assert.ok(indoors, `${size}: they go inside`);
  assert.ok(bodies().length > start && bodies().length <= 8, `${size}: children are born, within the cap`);
  assert.ok(bodies().every((b) => b.alive && b.health > 80), `${size}: everyone is well`);

  // loose stone turns up: wooden walls are rebuilt with it
  const floor = bodies().find((b) => b.homeY !== undefined)!.homeY!;
  const stoneCells = () => {
    let n = 0;
    for (const b of bodies()) {
      if (b.home === undefined) continue;
      for (let y = floor - 13; y < floor; y++) for (let x: number = b.home!; x < b.home! + 17; x++) {
        const i = y * sim.width + x;
        if (sim.grid.type[i] === MAT.STONE && sim.grid.seed[i] >= 240) n++;
      }
    }
    return n;
  };
  // some may already be in, if they have quarried it themselves
  const before = stoneCells();
  let pile = 0;
  for (let x = Math.floor(sim.width * 0.2); x < sim.width - 8 && pile < 120; x++) {
    if (bodies().some((b) => b.home !== undefined && x > b.home - 4 && x < b.home + 21)) continue;
    let top: number = floor;
    while (top > 0 && sim.grid.type[(top - 1) * sim.width + x] !== MAT.EMPTY) top = top - 1;
    if (top !== floor) continue;
    for (let y = floor - 3; y < floor; y++, pile++) sim.setCell(x, y, MAT.STONE);
  }
  run(20000);
  console.log(size, 'stone in walls', stoneCells(), 'pile', pile);
  assert.ok(stoneCells() > before + 40, `${size}: stone walls`);

  // fire at a house: alarm, water carried to it, and it is put out without anyone dying
  const b = bodies().find((q) => q.size === undefined && q.home !== undefined)!;
  for (let y = b.homeY! - 4; y < b.homeY!; y++) for (let x = b.home! - 6; x < b.home! - 3; x++) sim.setCell(x, y, MAT.WOOD);
  for (let x = b.home! - 6; x < b.home! - 3; x++) sim.setCell(x, b.homeY! - 5, MAT.FIRE);
  const fire = () => sim.grid.type.reduce((n, id) => n + (id === MAT.FIRE ? 1 : 0), 0);
  let alarmed = false, carried = false, out = -1;
  for (let t = 0; t < 3000; t++) {
    if (t < 600 && t % 10 === 0) sim.setCell(b.home! - 5, b.homeY! - 5, MAT.FIRE);
    sim.step();
    alarmed ||= bodies().some((q) => q.alarm !== undefined);
    carried ||= bodies().some((q) => q.goal === 'douse');
    if (t > 600 && out < 0 && fire() === 0) out = t;
  }
  console.log(size, 'alarm', alarmed, 'carried water', carried, 'out at', out, 'health', bodies().map((q) => q.health | 0).join());
  assert.ok(alarmed && carried, `${size}: they respond`);
  assert.ok(out > 0, `${size}: fire out`);
  assert.ok(bodies().every((q) => q.alive), `${size}: nobody dies`);
}
console.log('PASS phase10');
