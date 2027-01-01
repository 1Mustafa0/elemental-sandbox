import { SandboxSimulation } from '../src/engine/simulation';
import { PRESETS } from '../src/data/presets';
import { storeOf } from '../src/engine/humanTown';
const sim = new SandboxSimulation('medium', 22, 7);
const p = PRESETS.find((p) => p.id === 'village')!;
sim.resizeDims(p.size!.w, p.size!.h);
sim.clear();
const view = p.build(sim.width, sim.height, (x, y, i, t) => sim.setCell(x, y, i, t), (k, x, y) => sim.spawnEntity(k, x, y), (x, y, v) => sim.setCellData(x, y, v))!;
Object.assign(storeOf(sim.grid), structuredClone(view.plan));
let last = performance.now();
for (let t = 1; t <= 90000; t++) {
  sim.step();
  if (t % 10000 === 0) { const n = performance.now(); console.log(t, ((n - last) / 10000).toFixed(2), 'ms/step', sim.entities.length); last = n; }
}
