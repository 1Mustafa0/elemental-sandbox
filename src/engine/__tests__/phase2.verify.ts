import assert from 'node:assert/strict';
import { MAT, MatId } from '../../types/sandbox';
import { SandboxSimulation } from '../simulation';
import { CHUNK_SLEEP_TICKS } from '../tuning';

function countMaterial(sim: SandboxSimulation, id: MatId): number {
  let c = 0;
  for (let i = 0; i < sim.size; i++) {
    if (sim.grid.type[i] === id) c++;
  }
  return c;
}

function avgYMaterial(sim: SandboxSimulation, id: MatId): number {
  let sumY = 0;
  let count = 0;
  const w = sim.width;
  for (let y = 0; y < sim.height; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (sim.grid.type[row + x] === id) {
        sumY += y;
        count++;
      }
    }
  }
  return count > 0 ? sumY / count : -1;
}

/**
 * Computes left & right slope angles (degrees) via linear regression on column top heights
 * over [15%..85%] of each flank from the pile apex to avoid tip/toe rounding artifacts.
 */
function measurePileAngles(
  sim: SandboxSimulation,
  id: MatId,
  floorY: number
): { leftDeg: number; rightDeg: number; meanDeg: number; apexY: number; floatingCount: number } {
  const w = sim.width;
  const colTop = new Int32Array(w).fill(-1);
  let apexX = -1;
  let apexY = floorY;
  let floatingCount = 0;

  for (let x = 0; x < w; x++) {
    for (let y = 0; y < floorY; y++) {
      if (sim.grid.type[y * w + x] === id) {
        if (colTop[x] === -1) colTop[x] = y;
        // Check if grain is floating in air with no support below
        if (y + 1 < floorY && sim.grid.type[(y + 1) * w + x] === MAT.EMPTY) {
          floatingCount++;
        }
      }
    }
    if (colTop[x] !== -1 && colTop[x] < apexY) {
      apexY = colTop[x];
      apexX = x;
    }
  }

  let minX = apexX;
  let maxX = apexX;
  while (minX > 0 && colTop[minX - 1] !== -1) minX--;
  while (maxX < w - 1 && colTop[maxX + 1] !== -1) maxX++;

  const regressSlope = (xStart: number, xEnd: number): number => {
    const len = xEnd - xStart + 1;
    if (len < 4) return 0;
    const trim = Math.max(1, Math.floor(len * 0.15));
    const a = xStart + trim;
    const b = xEnd - trim;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    let n = 0;
    for (let x = a; x <= b; x++) {
      const hVal = floorY - colTop[x];
      sx += x;
      sy += hVal;
      sxx += x * x;
      sxy += x * hVal;
      n++;
    }
    const denom = n * sxx - sx * sx;
    if (Math.abs(denom) < 1e-6) return 0;
    const slope = (n * sxy - sx * sy) / denom;
    return Math.abs((Math.atan(slope) * 180) / Math.PI);
  };

  const leftDeg = regressSlope(minX, apexX);
  const rightDeg = regressSlope(apexX, maxX);
  return {
    leftDeg: Number(leftDeg.toFixed(2)),
    rightDeg: Number(rightDeg.toFixed(2)),
    meanDeg: Number(((leftDeg + rightDeg) * 0.5).toFixed(2)),
    apexY,
    floatingCount,
  };
}

function pourPile(id: MatId, seed = 0x2468ace1, pourTicks = 240, settleTicks = 120, ambientTemp = 22) {
  const sim = new SandboxSimulation('medium', ambientTemp, seed);
  sim.clear();
  const floorY = 140;
  for (let x = 20; x < 220; x++) {
    sim.setCell(x, floorY, MAT.WALL);
  }
  const cx = 120;
  for (let t = 0; t < pourTicks; t++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (sim.grid.type[12 * sim.width + (cx + dx)] === MAT.EMPTY) {
        sim.setCell(cx + dx, 12, id);
      }
    }
    sim.step();
  }
  for (let t = 0; t < settleTicks; t++) {
    sim.step();
  }
  const activeChunksAfterSettle = sim.getActiveChunkCount();
  return { sim, floorY, activeChunksAfterSettle };
}

// 1 & 2. Powder angle of repose + stickiness comparison
function testPowderPiles() {
  const dry = pourPile(MAT.SAND, 0x11223344, 240, 140, 22);
  const sandAngles = measurePileAngles(dry.sim, MAT.SAND, dry.floorY);
  assert.ok(
    sandAngles.leftDeg >= 30 && sandAngles.leftDeg <= 45,
    `Expected dry sand left slope 30..45 deg, got ${sandAngles.leftDeg}`
  );
  assert.ok(
    sandAngles.rightDeg >= 30 && sandAngles.rightDeg <= 45,
    `Expected dry sand right slope 30..45 deg, got ${sandAngles.rightDeg}`
  );
  assert.ok(
    Math.abs(sandAngles.leftDeg - sandAngles.rightDeg) <= 3.5,
    `Expected symmetric dry sand pile, got L=${sandAngles.leftDeg} vs R=${sandAngles.rightDeg}`
  );
  assert.equal(sandAngles.floatingCount, 0, 'Dry sand left floating grains');
  assert.equal(
    dry.activeChunksAfterSettle,
    0,
    `Expected settled dry sand chunks to sleep, got ${dry.activeChunksAfterSettle}`
  );

  const snowRun = pourPile(MAT.SNOW, 0x11223344, 240, 140, -6);
  const snowAngles = measurePileAngles(snowRun.sim, MAT.SNOW, snowRun.floorY);
  assert.ok(
    snowAngles.meanDeg > sandAngles.meanDeg,
    `Expected snow slope (${snowAngles.meanDeg}) steeper than dry sand (${sandAngles.meanDeg})`
  );
  assert.equal(snowRun.activeChunksAfterSettle, 0, 'Expected snow pile chunks to sleep cleanly');

  const wetRun = pourPile(MAT.WET_SOIL, 0x11223344, 240, 140, 22);
  const wetAngles = measurePileAngles(wetRun.sim, MAT.WET_SOIL, wetRun.floorY);
  assert.ok(
    wetAngles.meanDeg > sandAngles.meanDeg,
    `Expected wet soil slope (${wetAngles.meanDeg}) steeper than dry sand (${sandAngles.meanDeg})`
  );
  assert.equal(wetRun.activeChunksAfterSettle, 0, 'Expected wet soil pile chunks to sleep cleanly');

  return { sand: sandAngles, snow: snowAngles, wetSoil: wetAngles };
}

// 3. Sealed tank liquid leveling + conservation
function testSealedTankLeveling() {
  const sim = new SandboxSimulation('medium', 22, 0x778899aa);
  sim.clear();

  for (let x = 40; x <= 140; x++) {
    sim.setCell(x, 50, MAT.WALL);
    sim.setCell(x, 120, MAT.WALL);
  }
  for (let y = 50; y <= 120; y++) {
    sim.setCell(40, y, MAT.WALL);
    sim.setCell(140, y, MAT.WALL);
  }

  // Asymmetric left heap
  for (let y = 76; y <= 119; y++) {
    for (let x = 41; x <= 85; x++) {
      sim.setCell(x, y, MAT.WATER);
    }
  }
  const initialCount = countMaterial(sim, MAT.WATER);

  for (let t = 0; t < 320; t++) {
    sim.step();
  }

  const finalCount = countMaterial(sim, MAT.WATER);
  assert.equal(finalCount, initialCount, `Water conservation failed: ${finalCount} !== ${initialCount}`);

  let minTopY = 999;
  let maxTopY = -1;
  for (let x = 41; x <= 139; x++) {
    let topY = -1;
    for (let y = 51; y <= 119; y++) {
      if (sim.grid.type[y * sim.width + x] === MAT.WATER) {
        topY = y;
        break;
      }
    }
    assert.ok(topY !== -1, `Column ${x} missing water`);
    if (topY < minTopY) minTopY = topY;
    if (topY > maxTopY) maxTopY = topY;
  }
  assert.ok(
    maxTopY - minTopY <= 1,
    `Expected tank water surface flat within 1px, got minY=${minTopY}, maxY=${maxTopY}`
  );

  return { initialCount, finalCount, minTopY, maxTopY };
}

// 4. U-tube communicating vessels hydrostatic equalization & standing pillar collapse
function testUTubeAndPillar() {
  const sim = new SandboxSimulation('medium', 22, 0x31415926);
  sim.clear();

  // U-tube spanning x=60..120 with central baffle at x=90 leaving 6-cell bottom channel y=124..129
  for (let x = 60; x <= 120; x++) sim.setCell(x, 130, MAT.WALL);
  for (let y = 35; y <= 130; y++) {
    sim.setCell(60, y, MAT.WALL);
    sim.setCell(120, y, MAT.WALL);
  }
  for (let y = 35; y <= 123; y++) {
    sim.setCell(90, y, MAT.WALL);
  }

  // Higher water in left arm (y=50..129), much lower in right arm (y=110..129) + connect bottom bend
  for (let y = 50; y <= 129; y++) {
    for (let x = 61; x <= 89; x++) sim.setCell(x, y, MAT.WATER);
  }
  for (let y = 124; y <= 129; y++) {
    sim.setCell(90, y, MAT.WATER);
  }
  for (let y = 110; y <= 129; y++) {
    for (let x = 91; x <= 119; x++) sim.setCell(x, y, MAT.WATER);
  }

  const initialCount = countMaterial(sim, MAT.WATER);
  for (let t = 0; t < 600; t++) {
    sim.step();
  }
  const finalCount = countMaterial(sim, MAT.WATER);
  assert.equal(finalCount, initialCount, `U-tube lost/gained water: ${finalCount} !== ${initialCount}`);

  const avgSurface = (x0: number, x1: number) => {
    let sum = 0;
    let cnt = 0;
    for (let x = x0; x <= x1; x++) {
      for (let y = 36; y <= 129; y++) {
        if (sim.grid.type[y * sim.width + x] === MAT.WATER) {
          sum += y;
          cnt++;
          break;
        }
      }
    }
    return sum / cnt;
  };
  const leftAvgY = avgSurface(61, 89);
  const rightAvgY = avgSurface(91, 119);
  assert.ok(
    Math.abs(leftAvgY - rightAvgY) <= 1.5,
    `Expected U-tube arms to equalize, got left=${leftAvgY.toFixed(2)} vs right=${rightAvgY.toFixed(2)}`
  );

  // Standing vertical pillar in air must collapse flat
  const simPillar = new SandboxSimulation('medium', 22, 0x55556666);
  simPillar.clear();
  for (let x = 20; x < 220; x++) simPillar.setCell(x, 140, MAT.WALL);
  for (let y = 90; y < 140; y++) {
    for (let x = 118; x <= 121; x++) simPillar.setCell(x, y, MAT.WATER);
  }
  const pillarCount = countMaterial(simPillar, MAT.WATER);
  for (let t = 0; t < 180; t++) simPillar.step();
  assert.equal(countMaterial(simPillar, MAT.WATER), pillarCount);
  let highestWaterY = 140;
  for (let y = 0; y < 140; y++) {
    for (let x = 20; x < 220; x++) {
      if (simPillar.grid.type[y * simPillar.width + x] === MAT.WATER && y < highestWaterY) {
        highestWaterY = y;
      }
    }
  }
  const remainingHeight = 140 - highestWaterY;
  assert.ok(
    remainingHeight <= 4,
    `Expected water pillar to collapse flat (height <= 4), got height=${remainingHeight}`
  );

  return {
    initialCount,
    finalCount,
    leftAvgY: Number(leftAvgY.toFixed(2)),
    rightAvgY: Number(rightAvgY.toFixed(2)),
    pillarCollapsedHeight: remainingHeight,
  };
}

// 5 & 6. Density swaps: Oil floats on Water, Sand sinks & displaces Water
function testDensitySeparation() {
  const sim = new SandboxSimulation('medium', 22, 0x89abcdef);
  sim.clear();
  for (let x = 60; x <= 130; x++) {
    sim.setCell(x, 40, MAT.WALL);
    sim.setCell(x, 130, MAT.WALL);
  }
  for (let y = 40; y <= 130; y++) {
    sim.setCell(60, y, MAT.WALL);
    sim.setCell(130, y, MAT.WALL);
  }
  // Start Oil UNDER Water intentionally
  for (let y = 110; y <= 129; y++) {
    for (let x = 61; x <= 129; x++) sim.setCell(x, y, MAT.OIL);
  }
  for (let y = 85; y <= 109; y++) {
    for (let x = 61; x <= 129; x++) sim.setCell(x, y, MAT.WATER);
  }
  const oilBefore = countMaterial(sim, MAT.OIL);
  const waterBefore = countMaterial(sim, MAT.WATER);

  for (let t = 0; t < 360; t++) sim.step();

  const oilAfter = countMaterial(sim, MAT.OIL);
  const waterAfter = countMaterial(sim, MAT.WATER);
  assert.equal(oilAfter, oilBefore, 'Oil conservation failed');
  assert.equal(waterAfter, waterBefore, 'Water conservation failed');

  const oilAvgY = avgYMaterial(sim, MAT.OIL);
  const waterAvgY = avgYMaterial(sim, MAT.WATER);
  assert.ok(
    oilAvgY < waterAvgY - 12,
    `Expected oil (${oilAvgY.toFixed(1)}) to float well above water (${waterAvgY.toFixed(1)})`
  );

  // Drop Sand into Water tank
  const simSand = new SandboxSimulation('medium', 22, 0xfeedface);
  simSand.clear();
  for (let x = 60; x <= 130; x++) {
    simSand.setCell(x, 40, MAT.WALL);
    simSand.setCell(x, 130, MAT.WALL);
  }
  for (let y = 40; y <= 130; y++) {
    simSand.setCell(60, y, MAT.WALL);
    simSand.setCell(130, y, MAT.WALL);
  }
  for (let y = 100; y <= 129; y++) {
    for (let x = 61; x <= 129; x++) simSand.setCell(x, y, MAT.WATER);
  }
  const wBeforeSand = countMaterial(simSand, MAT.WATER);
  const wAvgYBefore = avgYMaterial(simSand, MAT.WATER);

  for (let y = 55; y <= 75; y++) {
    for (let x = 75; x <= 115; x++) simSand.setCell(x, y, MAT.SAND);
  }
  const sandBefore = countMaterial(simSand, MAT.SAND);

  for (let t = 0; t < 280; t++) simSand.step();

  const sandAfter = countMaterial(simSand, MAT.SAND);
  const wAfterSand = countMaterial(simSand, MAT.WATER);
  assert.equal(sandAfter, sandBefore, 'Sand conservation failed in water');
  assert.equal(wAfterSand, wBeforeSand, 'Water conservation failed under sand');

  const sandAvgY = avgYMaterial(simSand, MAT.SAND);
  const wAvgYAfter = avgYMaterial(simSand, MAT.WATER);
  assert.ok(sandAvgY > wAvgYAfter, `Expected sand (${sandAvgY.toFixed(1)}) below water (${wAvgYAfter.toFixed(1)})`);
  assert.ok(wAvgYAfter < wAvgYBefore, `Expected water displaced upward (${wAvgYAfter.toFixed(1)} < ${wAvgYBefore.toFixed(1)})`);

  return {
    oilAvgY: Number(oilAvgY.toFixed(2)),
    waterAvgY: Number(waterAvgY.toFixed(2)),
    sandAvgY: Number(sandAvgY.toFixed(2)),
    waterDisplacedFromY: Number(wAvgYBefore.toFixed(2)),
    waterDisplacedToY: Number(wAvgYAfter.toFixed(2)),
  };
}

// 7. Inverted gas stratification (Hydrogen -0.9, NitrogenGas -0.2, Propane +1.5)
function testGasStratification() {
  const sim = new SandboxSimulation('medium', 22, 0x0badc0de);
  sim.clear();

  for (let x = 80; x <= 140; x++) {
    sim.setCell(x, 40, MAT.WALL);
    sim.setCell(x, 120, MAT.WALL);
  }
  for (let y = 40; y <= 120; y++) {
    sim.setCell(80, y, MAT.WALL);
    sim.setCell(140, y, MAT.WALL);
  }

  // Inverted initial order: Propane on top, Nitrogen in middle, Hydrogen on bottom
  for (let y = 45; y <= 56; y++) {
    for (let x = 85; x <= 135; x++) sim.setCell(x, y, MAT.PROPANE);
  }
  for (let y = 74; y <= 85; y++) {
    for (let x = 85; x <= 135; x++) sim.setCell(x, y, MAT.NITROGEN_GAS);
  }
  for (let y = 104; y <= 115; y++) {
    for (let x = 85; x <= 135; x++) sim.setCell(x, y, MAT.HYDROGEN);
  }

  const h0 = countMaterial(sim, MAT.HYDROGEN);
  const n0 = countMaterial(sim, MAT.NITROGEN_GAS);
  const p0 = countMaterial(sim, MAT.PROPANE);

  for (let t = 0; t < 260; t++) sim.step();

  assert.equal(countMaterial(sim, MAT.HYDROGEN), h0);
  assert.equal(countMaterial(sim, MAT.NITROGEN_GAS), n0);
  assert.equal(countMaterial(sim, MAT.PROPANE), p0);

  const hY = avgYMaterial(sim, MAT.HYDROGEN);
  const nY = avgYMaterial(sim, MAT.NITROGEN_GAS);
  const pY = avgYMaterial(sim, MAT.PROPANE);
  assert.ok(
    hY < nY && nY < pY,
    `Expected stratified gases H(${hY.toFixed(1)}) < N(${nY.toFixed(1)}) < Propane(${pY.toFixed(1)})`
  );

  return {
    hydrogenAvgY: Number(hY.toFixed(2)),
    nitrogenAvgY: Number(nY.toFixed(2)),
    propaneAvgY: Number(pY.toFixed(2)),
  };
}

// Also verify 4-cell fall acceleration works strictly faster than 1 cell/tick
function testFallAcceleration() {
  const sim = new SandboxSimulation('medium', 22, 0x13572468);
  sim.clear();
  sim.setCell(100, 5, MAT.SAND);
  for (let t = 0; t < 20; t++) sim.step();
  let yAfter20 = -1;
  for (let y = 0; y < sim.height; y++) {
    if (sim.grid.type[y * sim.width + 100] === MAT.SAND) {
      yAfter20 = y;
      break;
    }
  }
  assert.ok(yAfter20 > 5 + 30, `Expected 4-cell fall acceleration (>35), got y=${yAfter20}`);
  return { startY: 5, after20TicksY: yAfter20 };
}

const piles = testPowderPiles();
const tank = testSealedTankLeveling();
const uTube = testUTubeAndPillar();
const density = testDensitySeparation();
const gases = testGasStratification();
const accel = testFallAcceleration();

console.log(
  JSON.stringify(
    {
      piles,
      tank,
      uTube,
      density,
      gases,
      fallAcceleration: accel,
      sleepTicksConfigured: CHUNK_SLEEP_TICKS,
    },
    null,
    2
  )
);
