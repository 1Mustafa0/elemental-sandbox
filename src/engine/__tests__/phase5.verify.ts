import assert from 'node:assert/strict';
import { MAT, MatId } from '../../types/sandbox';
import { SandboxSimulation } from '../simulation';
import { H_L_FOOT, H_PELVIS, H_R_FOOT, H_HEAD, createHuman } from '../bodies';

function floor(sim: SandboxSimulation, y: number, id: MatId = MAT.STONE) {
  for (let x = 0; x < sim.width; x++) for (let yy = y; yy < sim.height; yy++) sim.setCell(x, yy, id);
}

function human(sim: SandboxSimulation, x: number, y: number, dir = 1, walk = true) {
  const e = sim.spawnEntity(walk ? 'walker' : 'ball', x, y)!;
  if (!walk) e.body = createHuman(x, y, sim.gravityAngle, dir);
  e.dir = dir;
  return e;
}

function speed(e: ReturnType<typeof human>): number {
  const b = e.body!;
  let m = 0;
  for (const p of b.pts) m = Math.max(m, Math.hypot(p.x - p.px, p.y - p.py));
  return m * 4;
}

/** Human dropped on a sand pile settles upright; the pelvis stops travelling within 2 s (120 ticks). */
function testSettleOnSand() {
  const sim = new SandboxSimulation('medium', 22, 0xabc123);
  sim.clear();
  floor(sim, 120);
  // flat 8-cell sand bed (a 39 degree pile is a slide, not a place to stand)
  for (let h = 0; h < 8; h++) for (let x = 60; x <= 140; x++) sim.setCell(x, 119 - h, MAT.SAND);
  for (let i = 0; i < 200; i++) sim.step();
  const e = human(sim, 100, 60, 1, false);
  const pv: number[] = [];
  let upright = 0;
  let prevX = 0;
  let prevY = 0;
  for (let t = 0; t < 400; t++) {
    sim.step();
    const pl = e.body!.pts[H_PELVIS];
    const head = e.body!.pts[H_HEAD];
    if (t >= 120) {
      pv.push(Math.hypot(pl.x - prevX, pl.y - prevY));
      if (pl.y - head.y > 3.5) upright++;
    }
    prevX = pl.x;
    prevY = pl.y;
  }
  pv.sort((a, b) => a - b);
  const p95 = pv[Math.floor(pv.length * 0.95)];
  assert.ok(pv[pv.length >> 1] < 0.1 && p95 < 0.2, 'pelvis still travelling after 2 s: ' + p95);
  assert.ok(upright / pv.length > 0.95, 'not upright after settling');
  return { pelvisSpeedP50: +pv[pv.length >> 1].toFixed(4), pelvisSpeedP95AfterTwoSeconds: +p95.toFixed(4), uprightShare: +(upright / pv.length).toFixed(3), alive: e.body!.alive };
}

/** No tunnelling: fire a body straight down at max speed into a 2-cell floor. */
function testNoTunnel() {
  const sim = new SandboxSimulation('medium', 22, 0x777);
  sim.clear();
  for (let x = 0; x < sim.width; x++) {
    sim.setCell(x, 140, MAT.STONE);
    sim.setCell(x, 141, MAT.STONE);
  }
  const e = human(sim, 60, 40, 1, false);
  e.vy = 5; // 5 cells / tick = 300 cells / s
  let minFootY = 0;
  let maxY = 0;
  for (let t = 0; t < 200; t++) {
    sim.step();
    for (const p of e.body!.pts) maxY = Math.max(maxY, p.y);
    minFootY = e.body!.pts[H_L_FOOT].y;
  }
  return { maxPointY: +maxY.toFixed(2), floorTopY: 140, footY: +minFootY.toFixed(2) };
}

/** Walking: distance, foot sliding while the foot is the stance foot. */
function testWalk() {
  const sim = new SandboxSimulation('medium', 22, 0x999);
  sim.clear();
  floor(sim, 120);
  const e = human(sim, 40, 112, 1);
  for (let i = 0; i < 90; i++) sim.step();
  const x0 = e.body!.pts[H_PELVIS].x;
  let slide = 0;
  let maxFootSlide = 0;
  const prev = [e.body!.pts[H_L_FOOT].x, e.body!.pts[H_R_FOOT].x];
  let upright = 0;
  for (let i = 0; i < 300; i++) {
    sim.step();
    const b = e.body!;
    // a foot with grip > 0.5 is the stance foot; measure its horizontal drift per tick
    for (let f = 0; f < 2; f++) {
      const foot = b.pts[f === 0 ? H_L_FOOT : H_R_FOOT];
      if (foot.grip > 0.5 && b.groundTimer < 3) {
        const d = Math.abs(foot.x - prev[f]);
        slide += d;
        maxFootSlide = Math.max(maxFootSlide, d);
      }
      prev[f] = foot.x;
    }
    const head = b.pts[H_HEAD];
    const pelvis = b.pts[H_PELVIS];
    if (pelvis.y - head.y > 3) upright++;
  }
  const x1 = e.body!.pts[H_PELVIS].x;
  return {
    distanceCells: +(x1 - x0).toFixed(1),
    stanceFootDriftPerTickMax: +maxFootSlide.toFixed(3),
    uprightFrames: upright + ' / 300',
    alive: e.body!.alive,
  };
}

/** Buoyancy: floats in water, sinks in oil, burns in lava. */
function testFluids() {
  const out: Record<string, unknown> = {};
  for (const [name, id] of [['water', MAT.WATER], ['oil', MAT.OIL]] as Array<[string, MatId]>) {
    const sim = new SandboxSimulation('medium', 22, 0x555);
    sim.clear();
    floor(sim, 130);
    for (let x = 20; x < 140; x++) {
      sim.setCell(x, 59, MAT.STONE);
    }
    // walled tank
    for (let y = 60; y < 130; y++) {
      sim.setCell(20, y, MAT.STONE);
      sim.setCell(140, y, MAT.STONE);
    }
    for (let y = 70; y < 130; y++) for (let x = 21; x < 140; x++) sim.setCell(x, y, id);
    for (let i = 0; i < 120; i++) sim.step();
    const e = human(sim, 80, 100, 1, false);
    for (let i = 0; i < 300; i++) sim.step();
    const pelvisY = e.body!.pts[H_PELVIS].y;
    // surface level
    let surface = 130;
    for (let y = 60; y < 130; y++) {
      if (sim.grid.type[y * sim.width + 60] === id) {
        surface = y;
        break;
      }
    }
    out[name] = { pelvisY: +pelvisY.toFixed(1), surfaceY: surface, floorY: 130, floats: pelvisY < surface + 3 };
  }
  // lava
  const sim = new SandboxSimulation('medium', 22, 0x556);
  sim.clear();
  floor(sim, 130);
  for (let y = 100; y < 130; y++) for (let x = 40; x < 120; x++) sim.setCell(x, y, MAT.LAVA);
  const e = human(sim, 80, 90, 1);
  let deadAt = -1;
  let removedAt = -1;
  for (let i = 0; i < 400; i++) {
    sim.step();
    if (deadAt < 0 && e.body && !e.body.alive) deadAt = i;
    if (removedAt < 0 && !sim.entities.includes(e)) removedAt = i;
  }
  out.lava = { diedAtTick: deadAt, removedAtTick: removedAt };
  return out;
}

function testCrate() {
  const sim = new SandboxSimulation('medium', 22, 0x321);
  sim.clear();
  floor(sim, 130);
  const c = sim.spawnEntity('crate', 80, 60)!;
  for (let i = 0; i < 300; i++) sim.step();
  const pts = c.body!.pts;
  const ys = pts.map((p) => p.y);
  return { restY: +c.y.toFixed(2), spreadY: +(Math.max(...ys) - Math.min(...ys)).toFixed(2), angleDeg: +((c.angle * 180) / Math.PI).toFixed(1), speed: +speed(c as never).toFixed(4) };
}

function testDeterminism() {
  const run = (seed: number) => {
    const sim = new SandboxSimulation('medium', 22, seed);
    sim.clear();
    floor(sim, 120);
    human(sim, 60, 100, 1);
    sim.spawnEntity('crate', 100, 90);
    for (let i = 0; i < 400; i++) sim.step();
    return sim.hashState();
  };
  const a = run(7);
  const b = run(7);
  assert.equal(a, b, 'body physics must be deterministic');
  return { hashA: a, hashB: b };
}

function testNoAlloc() {
  const sim = new SandboxSimulation('medium', 22, 0x42);
  sim.clear();
  floor(sim, 120);
  for (let i = 0; i < 8; i++) human(sim, 30 + i * 18, 100, i % 2 ? 1 : -1);
  for (let i = 0; i < 100; i++) sim.step();
  const g = (globalThis as { gc?: () => void }).gc;
  g?.();
  const h0 = process.memoryUsage().heapUsed;
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 300; i++) sim.step();
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 300;
  g?.();
  const h1 = process.memoryUsage().heapUsed;
  return { msPerTickWith8Humans: +ms.toFixed(3), heapDeltaBytes: h1 - h0 };
}

const result = {
  settleOnSand: testSettleOnSand(),
  noTunnel: testNoTunnel(),
  walk: testWalk(),
  fluids: testFluids(),
  crate: testCrate(),
  determinism: testDeterminism(),
  perf: testNoAlloc(),
};
console.log(JSON.stringify(result, null, 1));
