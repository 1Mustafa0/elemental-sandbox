import assert from 'node:assert/strict';
import { PRESETS } from '../../data/presets';
import { MAT } from '../../types/sandbox';
import { SandboxSimulation } from '../simulation';
import { CHUNK_SLEEP_TICKS } from '../tuning';

function setupComplexScene(sim: SandboxSimulation) {
  PRESETS[0].build(sim.width, sim.height, sim.setCell, sim.spawnEntity);

  // Add reactions, fire, acid, electronics, and portals to exercise every pass
  for (let x = 30; x < 70; x++) {
    sim.setCell(x, 20, MAT.SAND);
    sim.setCell(x, 22, MAT.WATER);
    sim.setCell(x, 24, MAT.OIL);
    sim.setCell(x, 26, MAT.SALT);
  }
  sim.setCell(45, 18, MAT.ACID);
  sim.setCell(46, 18, MAT.ACID);
  sim.setCell(48, 28, MAT.FIRE);
  sim.setCell(49, 28, MAT.WOOD);

  // Simple wire + battery + switch + laser + bus circuit
  sim.setCell(12, 12, MAT.BATTERY_12V);
  sim.setCell(13, 12, MAT.SWITCH);
  sim.setCell(14, 12, MAT.WIRE);
  sim.setCell(15, 12, MAT.LASER);
  sim.toggleSwitchAt(13, 12, 1);

  sim.setCell(12, 16, MAT.BATTERY_5V);
  sim.setCell(13, 16, MAT.BUS_ENCODER);
  sim.setCell(14, 16, MAT.BUS_WIRE);
  sim.setCell(15, 16, MAT.RGB_LED);

  sim.spawnEntity('ball', 90, 20, 1.1, -0.4);
  sim.spawnEntity('crate', 110, 20, -0.5, 0);
}

// 1. Determinism test: identical result after 600 ticks for the same seed
function testDeterminism(): { hashA: number; hashB: number; hashDiffSeed: number } {
  const seed = 0x51a9c0de;
  const simA = new SandboxSimulation('medium', 22, seed);
  const simB = new SandboxSimulation('medium', 22, seed);
  setupComplexScene(simA);
  setupComplexScene(simB);

  for (let t = 0; t < 600; t++) {
    simA.step();
    simB.step();
  }

  const hashA = simA.hashState();
  const hashB = simB.hashState();

  assert.equal(hashA, hashB, `State hash mismatch after 600 ticks: ${hashA} !== ${hashB}`);
  assert.equal(simA.tickCount, simB.tickCount);
  assert.equal(simA.getRngSeed(), simB.getRngSeed());
  assert.deepEqual(simA.grid.type, simB.grid.type);
  assert.deepEqual(simA.grid.data, simB.grid.data);
  assert.deepEqual(simA.grid.heat, simB.grid.heat);
  assert.equal(simA.grid.slotCount, simB.grid.slotCount);
  assert.deepEqual(simA.entities, simB.entities);

  // Different seed must diverge
  const simDiff = new SandboxSimulation('medium', 22, 0x13579bdf);
  setupComplexScene(simDiff);
  for (let t = 0; t < 600; t++) {
    simDiff.step();
  }
  const hashDiffSeed = simDiff.hashState();
  assert.notEqual(hashA, hashDiffSeed, 'Different seeds unexpectedly produced identical hashes');

  return { hashA, hashB, hashDiffSeed };
}

// 2. Dirty-chunk sleep & neighbor-wake test
function testDirtyChunks() {
  const sim = new SandboxSimulation('medium', 22, 0x12345678);
  sim.clear();

  // Floor at chunk boundary y=63 (bottom of chunk cy=1, touching cy=2)
  for (let x = 20; x < 100; x++) {
    sim.setCell(x, 63, MAT.WALL);
  }
  // Place resting sand right at (31, 62) on the boundary between cx=0 and cx=1
  sim.setCell(31, 62, MAT.SAND);

  for (let t = 0; t < CHUNK_SLEEP_TICKS + 4; t++) {
    sim.step();
  }
  const asleepCount = sim.getActiveChunkCount();
  assert.equal(asleepCount, 0, `Expected all chunks to sleep once settled, got ${asleepCount}`);

  // Touching cell (31, 61) at chunk boundary x=31 must wake cx=0 AND neighbor cx=1
  sim.setCell(31, 61, MAT.SAND);
  sim.step();
  const awakeAfterDrop = sim.getActiveChunkCount();
  assert.ok(awakeAfterDrop >= 2, `Expected boundary drop to wake >=2 chunks, got ${awakeAfterDrop}`);

  return { totalChunks: sim.getTotalChunkCount(), asleepCount, awakeAfterDrop };
}

// 3. 100k active cells throughput & zero-allocation benchmark
function benchmark100kActiveCells() {
  // 400 x 260 = 104,000 cells total
  const sim = new SandboxSimulation('large', 22, 0xabcdef01);
  sim.resizeDims(400, 260);
  const w = sim.width;
  const h = sim.height;

  // Fill upper 250 rows across full width with 100,000 falling sand & water cells into empty bottom
  // Keep every other row alternating or dense block falling continuously over staggered barriers
  let placed = 0;
  for (let y = 0; y < h - 8; y++) {
    for (let x = 0; x < w; x++) {
      // Leave small checker pockets / bottom drop space so all 100k cells stay active!
      if (y < 252) {
        sim.grid.type[y * w + x] = (x + y) % 5 === 0 ? MAT.WATER : MAT.SAND;
        placed++;
      }
    }
  }
  // Open air rows at bottom 8 lines + clear center columns so continuous cascades occur across all chunks
  for (let y = 240; y < h; y++) {
    for (let x = 0; x < w; x++) {
      sim.grid.type[y * w + x] = MAT.EMPTY;
      if (y < 252) placed--;
    }
  }
  // Add small staggered shelves at bottom so flow churns continuously instead of freezing
  for (let x = 4; x < w - 4; x += 8) {
    sim.grid.type[(h - 3) * w + x] = MAT.WALL;
  }

  sim.grid.wakeAllChunks();

  // Warmup JIT
  for (let t = 0; t < 25; t++) {
    sim.step();
  }

  const benchTicks = 120;
  const timesMs = new Float64Array(benchTicks);
  if (typeof globalThis.gc === 'function') globalThis.gc();
  const heapBefore = process.memoryUsage().heapUsed;

  for (let t = 0; t < benchTicks; t++) {
    // Re-churn bottom cells up to top row every tick to keep all chunks + ~100k cells maximally active
    for (let x = 0; x < w; x++) {
      const bot = (h - 1) * w + x;
      if (sim.grid.type[bot] !== MAT.EMPTY) {
        sim.grid.type[bot] = MAT.EMPTY;
      }
      if (sim.grid.type[x] === MAT.EMPTY) {
        sim.grid.type[x] = x % 4 === 0 ? MAT.WATER : MAT.SAND;
      }
    }
    sim.grid.wakeAllChunks();

    const t0 = performance.now();
    sim.step();
    const dt = performance.now() - t0;
    timesMs[t] = dt;
  }

  if (typeof globalThis.gc === 'function') globalThis.gc();
  const heapAfter = process.memoryUsage().heapUsed;
  let sum = 0;
  for (let t = 0; t < benchTicks; t++) sum += timesMs[t];
  const meanMs = sum / benchTicks;
  timesMs.sort();
  const p95Ms = timesMs[Math.floor(benchTicks * 0.95)];

  // Count active non-empty cells inside grid
  let nonEmpty = 0;
  for (let i = 0; i < sim.size; i++) {
    if (sim.grid.type[i] !== MAT.EMPTY) nonEmpty++;
  }

  return {
    gridCells: sim.size,
    activeCells: nonEmpty,
    activeChunks: sim.getActiveChunkCount(),
    totalChunks: sim.getTotalChunkCount(),
    meanMs: Number(meanMs.toFixed(3)),
    p95Ms: Number(p95Ms.toFixed(3)),
    simFps: Number((1000 / meanMs).toFixed(1)),
    heapDeltaBytes: heapAfter - heapBefore,
  };
}

const det = testDeterminism();
const chunks = testDirtyChunks();
const bench = benchmark100kActiveCells();

console.log(JSON.stringify({ determinism: det, dirtyChunks: chunks, benchmark100k: bench }, null, 2));
