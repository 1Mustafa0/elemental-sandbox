/** A death is seen to: the body is carried to a grave, the children taken in, the house passed on. */
import assert from 'node:assert/strict';
import { SandboxSimulation } from '../simulation';
import { PRESETS } from '../../data/presets';
import { storeOf } from '../humanTown';

for (const seed of [11259375, 7, 99]) {
  const sim = new SandboxSimulation('medium', 22, seed);
  const preset = PRESETS.find((p) => p.id === 'village')!;
  sim.resizeDims(preset.size!.w, preset.size!.h);
  sim.clear();
  const view = preset.build(sim.width, sim.height, (x, y, id, t) => sim.setCell(x, y, id, t), (k, x, y) => sim.spawnEntity(k, x, y), (x, y, v) => sim.setCellData(x, y, v))!;
  sim.scene = view.scene;
  Object.assign(storeOf(sim.grid), structuredClone(view.plan));
  sim.weather = 'clear';
  for (let t = 0; t < 40000; t++) sim.step();

  const humans = () => sim.entities.filter((e) => e.body?.kind === 'human');
  const grown = humans().filter((e) => e.body!.alive && e.body!.size === undefined);
  const before = humans().length;
  const victims = [grown[0], grown[1]];
  for (const v of victims) v.body!.health = 0;
  let carried = false;
  let mourners = 0;
  for (let t = 0; t < 14000; t++) {
    sim.step();
    if (t % 20) continue;
    carried ||= victims.some((v) => v.body!.carriedBy !== undefined);
    mourners = Math.max(mourners, humans().filter((e) => e.body!.goal === 'mourn').length);
  }
  const store = storeOf(sim.grid);
  const orphans = humans().filter((e) => e.body!.alive && e.body!.size !== undefined && victims.some((v) => v.id === e.body!.parent));
  console.log(seed, 'people', before, '->', humans().length, 'graves', store.graves?.map((g) => g.x).join(), 'carried', carried, 'mourners', mourners);
  console.log((store.log ?? []).filter((l) => /⚰️|🤝|🔑|🕯️/u.test(l.text)).map((l) => l.text).join(' | '));
  assert.equal(store.graves?.length, 2, 'both are buried');
  assert.ok(carried, 'the body was carried');
  assert.ok(!humans().some((e) => victims.includes(e)), 'no bodies left lying');
  assert.equal(orphans.length, 0, 'children are taken in');
}
console.log('PASS phase20');
