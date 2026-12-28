import { SandboxSimulation } from '../simulation';
import { collapse, mendJob, mendStroke } from '../humanCollapse';
import { storeOf } from '../humanTown';
import { PART } from '../plantShape';
import { MAT } from '../../types/sandbox';

// A house stands while the ground is under it, and comes down when that is dug away.
const sim = new SandboxSimulation('small', 22, 7);
sim.clear();
const floor = sim.height - 30;
for (let y = floor; y < sim.height; y++) for (let x = 0; x < sim.width; x++) sim.setCell(x, y, MAT.STONE);
for (let y = floor - 10; y < floor; y++) for (let x = 40; x < 57; x++) { sim.setCell(x, y, MAT.WOOD); sim.setCellData(x, y, PART.BEAM); }
storeOf(sim.grid).vacant = [{ x: 40, floor }];
const built = () => sim.grid.type.reduce((n, id, i) => n + (id === MAT.WOOD && sim.grid.seed[i] >= 240 ? 1 : 0), 0);

const check = (ok: boolean, what: string) => { if (!ok) throw new Error(`Error: ${what}`); };
check(collapse(sim.entities, sim.grid, sim.rng).length === 0 && built() === 170, 'a house on solid ground stays up');
for (let y = floor; y < floor + 8; y++) for (let x = 40; x < 50; x++) sim.setCell(x, y, MAT.EMPTY);
check(collapse(sim.entities, sim.grid, sim.rng).length === 1, 'an undermined house falls');
check(built() === 0 && !storeOf(sim.grid).vacant?.length, 'nothing is left hanging');
check(sim.grid.type.every((id) => id !== MAT.SAWDUST), 'timber stays timber');
// the wreck is carried off and the hole filled
for (let k = 0; k < 400; k++) {
  const job = mendJob(sim.grid, [], 30);
  if (job) mendStroke(sim.grid, sim.rng, job);
  sim.step();
}
check(!mendJob(sim.grid, [], 30), 'the site is put right');
check((storeOf(sim.grid).logs ?? 0) > 0, 'the timber is kept');
for (let x = 40; x < 50; x++) check(sim.grid.type[(floor + 7) * sim.width + x] !== MAT.EMPTY, 'the hole is filled');
console.log('phase22 ok');
