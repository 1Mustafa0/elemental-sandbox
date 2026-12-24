/** The behaviour standard for people: each rule is one scenario. */
import assert from 'node:assert/strict';
import { Entity, MAT, MatId } from '../../types/sandbox';
import { SandboxSimulation } from '../simulation';

function world() {
  const sim = new SandboxSimulation('medium', 22, 0xabc123);
  sim.clear();
  const rect = (x0: number, y0: number, x1: number, y1: number, id: MatId) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) sim.setCell(x, y, id);
  };
  rect(0, 100, sim.width - 1, sim.height - 1, MAT.STONE);
  const pool = (x0: number, x1: number, deep: number, gap: number) => {
    rect(x0, 100, x1, 100 + deep, MAT.EMPTY);
    rect(x0, 100 + gap, x1, 100 + deep, MAT.WATER);
  };
  const person = (x: number, y: number, dir = 1): Entity => {
    const e = sim.spawnEntity('walker', x, y)!;
    e.dir = dir;
    return e;
  };
  return { sim, rect, pool, person };
}

/** Run with needs switched off until `done`, returning the least breath the first person had. */
function run(sim: SandboxSimulation, people: Entity[], ticks: number, done: () => boolean, needs = true): { ok: boolean; air: number } {
  let air = 600;
  for (let t = 0; t < ticks; t++) {
    sim.step();
    if (needs) for (const e of people) Object.assign(e.body!, { thirst: 0, hunger: 0, tired: 0 });
    air = Math.min(air, people[0].body!.air ?? 600);
    if (done()) return { ok: true, air };
  }
  return { ok: false, air };
}

/** Has been swimming and is now standing above the bank. */
function climbedOut(e: Entity) {
  let swam = false;
  return () => {
    swam ||= !!e.body!.swim;
    return swam && !e.body!.swim && e.body!.pts[2].y < 98 && e.body!.alive;
  };
}

for (const [name, x, gap] of [['falls in and climbs out', 100, 2], ['climbs a bank 6 above the water', 100, 6], ['goes to the near side', 64, 2]] as const) {
  const { sim, pool, person } = world();
  pool(60, 140, 30, gap);
  const e = person(x, 80);
  const r = run(sim, [e], 3000, climbedOut(e));
  assert.ok(r.ok, name);
  assert.ok(r.air > 500, `${name}: breathes (${r.air})`);
  console.log('PASS', name);
}

{
  const { sim, pool, person } = world();
  pool(60, 140, 40, 20);
  const e = person(100, 90);
  const r = run(sim, [e], 7200, () => false);
  assert.ok(e.body!.alive && e.body!.help && r.air > 400, `no way out: afloat and calling (${r.air})`);
  console.log('PASS stays afloat for two minutes with no way out');
}

{
  const { sim, pool, person } = world();
  pool(90, 140, 40, 11);
  const e = person(100, 90);
  const out = climbedOut(e);
  assert.ok(!run(sim, [e], 600, out).ok, 'bank is too high to manage alone');
  const friend = person(40, 92);
  assert.ok(run(sim, [e, friend], 3000, out).ok, 'helped out');
  assert.ok(!friend.body!.swim && friend.body!.alive, 'the helper does not jump in');
  console.log('PASS a friend helps from the bank');
}

{
  const { sim, rect, pool, person } = world();
  pool(80, 130, 24, 1);
  rect(150, 92, 152, 99, MAT.GRASS);
  const e = person(60, 92);
  let swam = false;
  const r = run(sim, [e], 4000, () => {
    Object.assign(e.body!, { thirst: 0, tired: 0, hunger: Math.max(60, e.body!.hunger ?? 0) });
    swam ||= !!e.body!.swim;
    return e.x > 145;
  }, false);
  assert.ok(r.ok && swam, 'swims across to food');
  console.log('PASS swims across on an errand');
}

{
  const { sim, pool, person } = world();
  pool(120, 150, 10, 1);
  const e = person(100, 92, -1);
  run(sim, [e], 60, () => false);
  e.body!.onFire = 200;
  assert.ok(run(sim, [e], 200, () => !e.body!.onFire && e.body!.submerged > 0).ok, 'runs to water');
  console.log('PASS a burning person makes for water');
}

{
  const { sim, person } = world();
  const e = person(100, 92);
  run(sim, [e], 60, () => false);
  e.body!.onFire = 200;
  let rolled = false;
  assert.ok(run(sim, [e], 120, () => (rolled ||= e.body!.act === 'roll') && !e.body!.onFire).ok, 'drops and rolls');
  console.log('PASS with no water they drop and roll');
}

{
  const { sim, person } = world();
  const e = person(100, 92);
  run(sim, [e], 200, () => false);
  assert.ok(!e.body!.chilled, 'mild weather is not cold');
  console.log('PASS nobody shivers on a mild day');
}

{
  const { sim, pool, person } = world();
  pool(60, 140, 4, 0);
  const e = person(100, 80);
  run(sim, [e], 30, () => false);
  e.body!.stun = 90;
  const r = run(sim, [e], 1500, () => false);
  assert.ok(e.body!.alive && r.air > 300 && (e.body!.air ?? 0) > 500, `gets up out of shallow water (${r.air})`);
  console.log('PASS someone knocked down in shallow water gets up');
}
