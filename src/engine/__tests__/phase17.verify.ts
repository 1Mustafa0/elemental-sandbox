/** Going without is now dangerous, the sick are tended and a hearth burns through the snow. */
import assert from 'node:assert/strict';
import { SandboxSimulation } from '../simulation';
import { PRESETS } from '../../data/presets';
import { MAT } from '../../types/sandbox';
import { storeOf } from '../humanTown';

const village = () => {
  const sim = new SandboxSimulation('medium', 22, 0xabc123);
  const preset = PRESETS.find((p) => p.id === 'village')!;
  sim.resizeDims(preset.size!.w, preset.size!.h);
  sim.clear();
  const view = preset.build(sim.width, sim.height, (x, y, id, t) => sim.setCell(x, y, id, t), (k, x, y) => sim.spawnEntity(k, x, y), (x, y, v) => sim.setCellData(x, y, v))!;
  Object.assign(storeOf(sim.grid), structuredClone(view.plan));
  return sim;
};
const bodies = (sim: SandboxSimulation) => sim.entities.filter((e) => e.body?.kind === 'human').map((e) => e.body!);
const log = (sim: SandboxSimulation) => (storeOf(sim.grid).log ?? []).map((l) => l.text);

// a well-provided village lives through a winter, with a healer and a fire
{
  const sim = village();
  for (let t = 0; t < 45000; t++) sim.step();
  sim.weather = 'winter';
  let lit = 0;
  for (let t = 0; t < 20000; t++) {
    sim.step();
    lit = Math.max(lit, storeOf(sim.grid).hearth?.lit ?? 0);
  }
  console.log('winter: health', bodies(sim).map((b) => b.health | 0).join(), 'hearth', lit, 'store', storeOf(sim.grid).wood, storeOf(sim.grid).food);
  assert.ok(bodies(sim).every((b) => b.alive), 'nobody is lost in a provided winter');
  assert.ok(bodies(sim).some((b) => b.healer), 'there is a healer');
  assert.ok(lit > 0, 'the hearth is lit');
  // an injured person is tended
  const hurt = bodies(sim).find((b) => !b.healer && b.size === undefined)!;
  hurt.health = 20;
  for (let t = 0; t < 6000; t++) sim.step();
  console.log('healed to', hurt.health | 0);
  assert.ok(hurt.alive && hurt.health > 60);
}

// with nothing to drink or eat they die, unless that is switched off
for (const gentle of [false, true]) {
  const sim = village();
  storeOf(sim.grid).marks = { gentle };
  const bare = () => {
    for (let i = 0; i < sim.grid.type.length; i++) {
      const id = sim.grid.type[i];
      if (id === MAT.WATER || id === MAT.GRASS || id === MAT.WHEAT) sim.grid.eraseCell(i % sim.width, (i / sim.width) | 0);
    }
    const s = storeOf(sim.grid);
    s.food = 0;
    s.grain = 0;
  };
  let warned = false;
  let died = false;
  for (let t = 0; t < 40000; t++) {
    if (t % 20 === 0) bare();
    sim.step();
    warned ||= log(sim).some((l) => l.includes('is in danger'));
    // noted as it happens: newcomers may have settled by the end of the run
    died ||= bodies(sim).some((b) => !b.alive);
  }
  const alive = bodies(sim).filter((b) => b.alive).length;
  console.log('gentle', gentle, 'alive', alive, 'of', bodies(sim).length, log(sim).filter((l) => /died|danger/.test(l)).slice(-3).join(' | '));
  if (gentle) assert.equal(alive, bodies(sim).length);
  else {
    assert.ok(warned, 'danger is announced');
    assert.ok(died, 'going without can kill');
  }
}
console.log('PASS phase17');
