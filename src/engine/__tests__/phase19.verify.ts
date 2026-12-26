/** Raw materials behave as in life: ore needs coal to give metal, clay bakes, buried wood chars. */
import assert from 'node:assert/strict';
import { SandboxSimulation } from '../simulation';
import { MAT } from '../../types/sandbox';

function world() {
  const sim = new SandboxSimulation('small', 22, 5);
  sim.clear();
  for (let x = 0; x < sim.width; x++) for (let y = 90; y < sim.height; y++) sim.setCell(x, y, MAT.INDESTRUCTIBLE);
  return sim;
}
type S = ReturnType<typeof world>;
const rect = (s: S, x0: number, y0: number, x1: number, y1: number, m: number) => {
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) s.setCell(x, y, m as never);
};
const count = (s: S, ...m: number[]) => s.grid.type.filter((t) => m.includes(t)).length;
const run = (s: S, n: number, seen: number[] = []) => {
  const hit = new Set<number>();
  for (let t = 0; t < n; t++) {
    s.step();
    for (const m of seen) if (count(s, m)) hit.add(m);
  }
  return hit;
};

/** An open clay-free crucible: ore below, coal heaped on it, lit from the top. */
function furnace(ore: number, coalRows: number) {
  const s = world();
  rect(s, 59, 70, 59, 89, MAT.INDESTRUCTIBLE);
  rect(s, 72, 70, 72, 89, MAT.INDESTRUCTIBLE);
  rect(s, 60, 86, 71, 89, ore);
  if (coalRows) {
    rect(s, 60, 86 - coalRows, 71, 85, MAT.COAL);
    rect(s, 60, 85 - coalRows, 71, 85 - coalRows, MAT.FIRE);
  }
  return s;
}

for (const [name, ore, metal, melt] of [
  ['copper', MAT.COPPER_ORE, MAT.COPPER, MAT.MOLTEN_COPPER],
  ['iron', MAT.IRON_ORE, MAT.METAL, MAT.MOLTEN_METAL],
] as const) {
  const s = furnace(ore, 8);
  for (let t = 0; t < 40; t++) {
    rect(s, 60, 70, 71, 77, MAT.FIRE);
    s.step();
  }
  run(s, 1500);
  const got = count(s, metal, melt);
  console.log(name, 'with coal: metal', got, 'ore left', count(s, ore));
  assert.ok(got > 0, name + ' is smelted');

  const bare = furnace(ore, 0);
  rect(bare, 60, 78, 71, 83, MAT.LAVA);
  run(bare, 1500);
  console.log(name, 'with lava only: metal', count(bare, metal, melt));
  assert.equal(count(bare, metal, melt), 0, name + ' needs carbon');
}

{
  const s = world();
  rect(s, 60, 86, 70, 89, MAT.CLAY);
  for (let t = 0; t < 200; t++) {
    rect(s, 60, 85, 70, 85, MAT.FIRE);
    s.step();
  }
  console.log('clay under fire: brick', count(s, MAT.WALL));
  assert.ok(count(s, MAT.WALL) > 0);
}
{
  const s = world();
  rect(s, 58, 72, 74, 89, MAT.INDESTRUCTIBLE);
  rect(s, 60, 80, 72, 82, MAT.WOOD);
  rect(s, 60, 83, 72, 89, MAT.LAVA);
  const seen = run(s, 1500, [MAT.FIRE, MAT.ASH]);
  console.log('sealed wood: charcoal', count(s, MAT.COAL), 'ash', count(s, MAT.ASH));
  assert.ok(count(s, MAT.COAL) > 0 && !seen.has(MAT.ASH), 'no air, so charcoal and no burning');
}
for (const [name, m, out] of [['sand', MAT.SAND, MAT.MOLTEN_GLASS], ['stone', MAT.STONE, MAT.LAVA]] as const) {
  const s = world();
  rect(s, 50, 85, 80, 89, m);
  const before = count(s, m);
  rect(s, 56, 70, 74, 84, MAT.LAVA);
  run(s, 1500);
  console.log(name, 'under lava: melted or changed', before - count(s, m), out === MAT.MOLTEN_GLASS ? 'glass ' + count(s, MAT.GLASS, out) : '');
  if (m === MAT.SAND) assert.ok(count(s, MAT.GLASS, out) > 0, 'lava still makes glass');
}
console.log('PASS phase19');
