import assert from 'node:assert/strict';
import { MAT } from '../../types/sandbox';
import { EffectsSystem } from '../effects';
import { buildPaletteTextureData } from '../materialsTable';
import { SandboxSimulation } from '../simulation';
import {
  FX_MAX_EMBERS,
  FX_MAX_FLASHES,
  FX_MAX_SPARKS,
  FX_MAX_TRACERS,
} from '../tuning';

function testPaletteTexture() {
  const pal = buildPaletteTextureData();
  assert.equal(pal.length, 256 * 3 * 4, 'palette texture must be 256x3 RGBA8');

  const row1 = 256 * 4;
  const row2 = 512 * 4;

  // EMPTY alpha = 0
  assert.equal(pal[MAT.EMPTY * 4 + 3], 0);
  // WATER translucent
  assert.ok(pal[MAT.WATER * 4 + 3] > 180 && pal[MAT.WATER * 4 + 3] < 255);
  // METAL opaque + high bevel
  assert.equal(pal[MAT.METAL * 4 + 3], 255);
  assert.ok(pal[row1 + MAT.METAL * 4 + 1] >= 220, 'metal must have strong bevel property');
  // SAND granular variance + opaque
  assert.equal(pal[MAT.SAND * 4 + 3], 255);
  assert.ok(pal[row1 + MAT.SAND * 4 + 0] >= 100, 'sand must have granular luminance variance');
  // LAVA high emissive + tag 15
  assert.ok(pal[row1 + MAT.LAVA * 4 + 2] >= 200, 'lava must carry strong base emissive');
  assert.equal(pal[row2 + MAT.LAVA * 4 + 2], 15);

  return { bytes: pal.length, metalBevel: pal[row1 + MAT.METAL * 4 + 1], sandVar: pal[row1 + MAT.SAND * 4 + 0] };
}

function testDirtyRowUploadAndPacking() {
  const sim = new SandboxSimulation('medium', 22, 0x12345678);
  sim.clear();

  const uploads: Array<{ startY: number; rowCount: number }> = [];
  const spy = {
    uploadCellRows(_buf: Uint8Array, startY: number, rowCount: number) {
      uploads.push({ startY, rowCount });
    },
  };

  // Force full upload
  const fullRows = sim.syncWebGLGrid(spy, true);
  assert.equal(fullRows, sim.height);
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].startY, 0);
  assert.equal(uploads[0].rowCount, sim.height);

  // Let idle chunks sleep (CHUNK_SLEEP_TICKS = 10)
  for (let t = 0; t < 15; t++) sim.step();
  uploads.length = 0;
  const settledRows = sim.syncWebGLGrid(spy, false);
  assert.equal(settledRows, 0, 'settled world must upload 0 dirty rows');
  assert.equal(uploads.length, 0);

  // Place a static METAL cell at y=40 (band 1: rows 32..63) and pack immediately
  sim.setCell(80, 40, MAT.METAL, 22);
  uploads.length = 0;
  const partialRows = sim.syncWebGLGrid(spy, false);
  assert.equal(partialRows, 32, `expected only dirty band (32 rows), got ${partialRows}`);
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].startY, 32);

  // Verify packed R, G, B channels at (80, 40)
  const idx = 40 * sim.width + 80;
  const p = idx * 4;
  assert.equal(sim.renderPackBuffer[p], MAT.METAL);
  assert.equal(sim.renderPackBuffer[p + 2], sim.grid.heat[idx]);

  // Verify zero heap allocation across repeated sync + effects step
  const prevBuf = sim.renderPackBuffer;
  for (let t = 0; t < 60; t++) {
    sim.syncWebGLGrid(spy, false);
  }
  assert.equal(sim.renderPackBuffer, prevBuf, 'renderPackBuffer must be reused without reallocation');

  return { fullRows, settledRows, partialRows };
}

function testFixedPoolEffects() {
  const sim = new SandboxSimulation('small', 22, 0x87654321);
  sim.clear();

  // Trigger explosion -> flash + radial sparks
  sim.explode(80, 50, 12, 1600, true);
  assert.ok(sim.effects.flashCount >= 1, 'explosion should spawn additive flash');
  assert.ok(sim.effects.sparkCount >= 8, 'explosion should spawn radial sparks');

  // Trigger lightning -> sparks + arc
  sim.paintBrush(40, 20, 2, MAT.LIGHTNING, false);
  assert.ok(sim.electronics.teslaArcs.length >= 1, 'lightning should record arc overlay');

  // Step ticks -> fire/burning emits embers
  for (let t = 0; t < 15; t++) sim.step();
  const embersActive = sim.effects.emberCount;
  assert.ok(embersActive > 0, 'fire from explosion should emit additive embers');

  // Overflow protection on fixed pools
  const fx = new EffectsSystem();
  for (let i = 0; i < FX_MAX_SPARKS + 40; i++) fx.spawnSpark(i, 10, 1, -1);
  for (let i = 0; i < FX_MAX_EMBERS + 40; i++) fx.spawnEmber(i, 10, 0, -1);
  for (let i = 0; i < FX_MAX_FLASHES + 10; i++) fx.spawnFlash(i, 10, 8);
  for (let i = 0; i < FX_MAX_TRACERS + 20; i++) fx.spawnTracer(0, 0, i, 10);

  assert.equal(fx.sparkCount, FX_MAX_SPARKS);
  assert.equal(fx.emberCount, FX_MAX_EMBERS);
  assert.equal(fx.flashCount, FX_MAX_FLASHES);
  assert.equal(fx.tracerCount, FX_MAX_TRACERS);

  return {
    flashCount: sim.effects.flashCount,
    embersActive,
    poolCaps: { FX_MAX_SPARKS, FX_MAX_EMBERS, FX_MAX_FLASHES, FX_MAX_TRACERS },
  };
}

function main() {
  const palette = testPaletteTexture();
  const dirtyUpload = testDirtyRowUploadAndPacking();
  const fx = testFixedPoolEffects();

  console.log(
    JSON.stringify(
      {
        status: 'PASS',
        palette,
        dirtyUpload,
        fx,
      },
      null,
      2
    )
  );
}

main();
