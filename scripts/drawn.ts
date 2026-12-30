// A hand-drawn world (stone hill with ore, rolling ground, a pond) run headless.
// `npm run drawn` or `npm run drawn -- <seed> <ticks>`.
import { SandboxSimulation } from '../src/engine/simulation';
import { MAT, type MatId } from '../src/types/sandbox';
import { storeOf } from '../src/engine/humanTown';

const [seed = 1, ticks = 40000] = process.argv.slice(2).map(Number);
const sim = new SandboxSimulation('medium', 22, seed);
sim.resizeDims(520, 160);
sim.clear();
sim.weather = 'clear';
const g = sim.grid;
const set = (x: number, y: number, id: number) => sim.setCell(x, y, id as MatId, undefined);
const top = (x: number) => {
  let y = 100;
  while (y < 159 && g.type[y * g.width + x] === MAT.EMPTY) y++;
  return y;
};
for (let x = 0; x < 520; x++) {
  const from = x > 260 ? 130 : 130 + Math.round(5 * Math.sin(x / 11) + 2 * Math.sin(x / 4)) + (x > 128 && x < 142 ? 6 : 0);
  for (let y = from; y < 160; y++) set(x, y, MAT.SOIL);
}
for (let x = 0; x < 64; x++) for (let y = x < 12 ? 40 : x < 44 ? 34 + x * 2 : 100; y < 160; y++) set(x, y, MAT.STONE);
const blob = (cx: number, cy: number, r: number, id: number) => {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) set(cx + x, cy + y, id);
};
blob(30, 116, 9, MAT.COAL);
blob(50, 126, 7, MAT.COPPER_ORE);
blob(16, 134, 9, MAT.IRON_ORE);
for (let x = 240; x < 290; x++) for (let y = 120; y < 156; y++) set(x, y, y < 131 ? MAT.EMPTY : x < 242 || x >= 288 || y >= 150 ? MAT.STONE : MAT.WATER);
for (let x = 66; x < 236; x += 2) {
  const y = top(x);
  if (g.type[y * g.width + x] !== MAT.SOIL) continue;
  set(x, y - 1, MAT.GRASS);
  set(x + 1, y - 1, MAT.GRASS);
}
for (const tx of [96, 150, 214]) {
  const y = top(tx);
  for (let k = 1; k <= 16; k++) {
    set(tx, y - k, MAT.TREE);
    set(tx + 1, y - k, MAT.TREE);
  }
  for (let dx = -4; dx <= 5; dx++) for (let dy = 16; dy < 24; dy++) set(tx + dx, y - dy, MAT.TREE);
}
storeOf(g).drawn = true;
for (let k = 0; k < 7; k++) sim.spawnEntity('walker', 80 + k * 14, 100);

const s = storeOf(g);
for (let t = 1; t <= ticks; t++) {
  sim.step();
  if (t % 10000 && t !== ticks) continue;
  const people = sim.entities.filter((e) => e.body?.alive);
  console.log(t, `alive ${people.length} houses ${people.filter((e) => (e.body!.built ?? 0) > 10).length} tech ${s.tech?.length} galleries ${s.bores?.map((b) => b.floors.length)}`, JSON.stringify(s.mats));
}
