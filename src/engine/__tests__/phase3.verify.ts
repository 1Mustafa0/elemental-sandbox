import assert from 'node:assert/strict';
import { MAT, MatId } from '../../types/sandbox';
import { heatQToCelsius } from '../materialsTable';
import { SandboxSimulation } from '../simulation';
import { THERMAL_GLOW_START_C } from '../tuning';

function getTempAt(sim: SandboxSimulation, x: number, y: number): number {
  return heatQToCelsius(sim.grid.heat[y * sim.width + x]);
}

function countInBox(
  sim: SandboxSimulation,
  id: MatId,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): number {
  let count = 0;
  for (let y = y0; y <= y1; y++) {
    const row = y * sim.width;
    for (let x = x0; x <= x1; x++) {
      if (sim.grid.type[row + x] === id) count++;
    }
  }
  return count;
}

function hashGridAndHeat(sim: SandboxSimulation): number {
  let h = 2166136261 >>> 0;
  const types = sim.grid.type;
  const heat = sim.grid.heat;
  for (let i = 0; i < sim.size; i++) {
    h ^= types[i];
    h = Math.imul(h, 16777619) >>> 0;
    h ^= heat[i];
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function testHeatedMetalBar() {
  const sim = new SandboxSimulation('medium', 22, 0x31415927);
  sim.clear();

  // Right-going bar crossing chunk boundary at x = 32 (x = 20..59, y = 60..61)
  for (let x = 20; x < 60; x++) {
    sim.setCell(x, 60, MAT.METAL);
    sim.setCell(x, 61, MAT.METAL);
  }
  // Left-going mirrored bar crossing chunk boundary at x = 128 (x = 120..159, y = 100..101)
  for (let x = 120; x < 160; x++) {
    sim.setCell(x, 100, MAT.METAL);
    sim.setCell(x, 101, MAT.METAL);
  }

  for (let t = 0; t < 400; t++) {
    // Sustain glowing heat source on one end of each bar
    sim.setCell(20, 60, MAT.METAL, 1400);
    sim.setCell(20, 61, MAT.METAL, 1400);
    sim.setCell(159, 100, MAT.METAL, 1400);
    sim.setCell(159, 101, MAT.METAL, 1400);
    sim.step();
  }

  const rightTemps: number[] = [];
  for (let d = 0; d < 40; d++) {
    rightTemps.push(getTempAt(sim, 20 + d, 60));
  }
  const leftTemps: number[] = [];
  for (let d = 0; d < 40; d++) {
    leftTemps.push(getTempAt(sim, 159 - d, 100));
  }

  let glowCells = 0;
  for (let d = 0; d < 40; d++) {
    if (rightTemps[d] >= THERMAL_GLOW_START_C) glowCells++;
  }

  // Progressive monotonic cooling along the bar
  assert.ok(rightTemps[2] > rightTemps[8], `near should be hotter than mid (${rightTemps[2]} vs ${rightTemps[8]})`);
  assert.ok(rightTemps[8] > rightTemps[20], `mid should be hotter than far (${rightTemps[8]} vs ${rightTemps[20]})`);
  assert.ok(rightTemps[39] < THERMAL_GLOW_START_C, `far end should remain below glow threshold (${rightTemps[39]})`);
  assert.ok(glowCells >= 5 && glowCells <= 30, `progressive glow zone should span 5..30 cells, got ${glowCells}`);

  // Leftward across chunk boundary x=128 should match rightward across x=32 closely
  const symDiffMid = Math.abs(rightTemps[12] - leftTemps[12]);
  assert.ok(
    symDiffMid <= 120,
    `symmetric chunk conduction mismatch at d=12: right=${rightTemps[12]} left=${leftTemps[12]}`
  );

  return {
    d0: rightTemps[0],
    d5: rightTemps[5],
    d10: rightTemps[10],
    d20: rightTemps[20],
    d35: rightTemps[35],
    glowCells,
    leftD12: leftTemps[12],
    rightD12: rightTemps[12],
  };
}

function testBorderAndAirHeatLoss() {
  const sim = new SandboxSimulation('small', 22, 0x11223344);
  sim.clear();

  // Cell at world border (0, 50)
  sim.setCell(0, 50, MAT.METAL, 600);

  // Interior cell at (80, 50) insulated on all 4 sides with aerogel
  sim.setCell(80, 50, MAT.METAL, 600);
  sim.setCell(79, 50, MAT.AEROGEL, 22);
  sim.setCell(81, 50, MAT.AEROGEL, 22);
  sim.setCell(80, 49, MAT.AEROGEL, 22);
  sim.setCell(80, 51, MAT.AEROGEL, 22);

  // Exposed interior stone in air
  sim.setCell(40, 50, MAT.STONE, 600);

  for (let t = 0; t < 160; t++) {
    sim.step();
  }

  const borderTemp = getTempAt(sim, 0, 50);
  const insulatedTemp = getTempAt(sim, 80, 50);
  const stoneAirTemp = getTempAt(sim, 40, 50);

  assert.ok(borderTemp < insulatedTemp - 100, `border cell (${borderTemp}C) should lose heat much faster than insulated (${insulatedTemp}C)`);
  assert.ok(borderTemp < 350, `border cell should cool significantly from 600C, got ${borderTemp}C`);
  assert.ok(stoneAirTemp < 350, `exposed stone in air should cool significantly, got ${stoneAirTemp}C`);

  return { borderTemp, insulatedTemp, stoneAirTemp };
}

function testIceMeltsSurfaceInward() {
  const sim = new SandboxSimulation('medium', 22, 0x55667788);
  sim.clear();

  // Insulated aerogel tray underneath with slight lips so melted water sits visibly around block
  for (let x = 96; x <= 117; x++) {
    sim.setCell(x, 86, MAT.AEROGEL);
  }
  sim.setCell(96, 85, MAT.AEROGEL);
  sim.setCell(117, 85, MAT.AEROGEL);

  // 14x14 solid ice block: x=100..113, y=72..85
  const x0 = 100;
  const x1 = 113;
  const y0 = 72;
  const y1 = 85;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      sim.setCell(x, y, MAT.ICE); // defaultTemp -12 C
    }
  }
  const initialIce = countInBox(sim, MAT.ICE, x0, y0, x1, y1);
  assert.equal(initialIce, 14 * 14);

  // After 10 ticks: should NOT flash-melt all at once
  for (let t = 0; t < 10; t++) sim.step();
  const earlyIce = countInBox(sim, MAT.ICE, x0, y0, x1, y1);
  assert.ok(earlyIce > initialIce * 0.65, `ice should melt gradually, earlyIce=${earlyIce}/${initialIce}`);

  // Step until perimeter has clearly begun melting while interior core stays frozen
  let midSnapshot: { tick: number; totalIce: number; coreIce: number; outerIce: number; water: number } | null = null;
  for (let t = 11; t <= 3600; t++) {
    sim.step();
    const totalIce = countInBox(sim, MAT.ICE, x0, y0, x1, y1);
    const coreIce = countInBox(sim, MAT.ICE, 104, 76, 109, 81); // 6x6 = 36 center cells
    const outerIce = totalIce - coreIce;
    const water = countInBox(sim, MAT.WATER, 95, 70, 118, 86);
    if (coreIce === 36 && outerIce < initialIce - 36 - 14 && water >= 8) {
      midSnapshot = { tick: t, totalIce, coreIce, outerIce, water };
      break;
    }
  }

  assert.ok(midSnapshot !== null, 'expected surface ice to melt to water while 6x6 interior core remains frozen');

  // Continue until most/all ice melts
  for (let t = midSnapshot.tick; t < midSnapshot.tick + 2400; t++) sim.step();
  const lateIce = countInBox(sim, MAT.ICE, x0, y0, x1, y1);
  assert.ok(lateIce < midSnapshot.totalIce, `ice should keep melting over time (${lateIce} < ${midSnapshot.totalIce})`);

  return { initialIce, earlyIce, midSnapshot, lateIce };
}

function testWaterBoilsAtContactLine() {
  const sim = new SandboxSimulation('medium', 22, 0x778899aa);
  sim.clear();

  // Tall aerogel tank: x=85..115, metal hotplate at y=110..112
  for (let y = 60; y <= 112; y++) {
    sim.setCell(85, y, MAT.AEROGEL);
    sim.setCell(115, y, MAT.AEROGEL);
  }
  for (let x = 86; x <= 114; x++) {
    sim.setCell(x, 110, MAT.METAL, 340);
    sim.setCell(x, 111, MAT.METAL, 340);
    sim.setCell(x, 112, MAT.METAL, 340);
  }
  // 26-cell deep water pool: y = 84..109, x = 86..114
  for (let y = 84; y <= 109; y++) {
    for (let x = 86; x <= 114; x++) {
      sim.setCell(x, y, MAT.WATER, 22);
    }
  }

  let steamPeak = 0;
  let upperPoolMidBoil = false;
  let contactTempAt45 = 0;
  let upperTempAt45 = 0;

  for (let t = 0; t < 100; t++) {
    // Sustain hot metal plate underside at 360 C
    for (let x = 86; x <= 114; x++) {
      sim.setCell(x, 112, MAT.METAL, 360);
    }
    sim.step();

    const steamInTank = countInBox(sim, MAT.STEAM, 86, 40, 114, 109);
    if (steamInTank > steamPeak) steamPeak = steamInTank;

    if (t === 45) {
      let sumBot = 0;
      let countBot = 0;
      let sumTop = 0;
      let countTop = 0;
      for (let x = 87; x <= 113; x++) {
        if (sim.grid.type[109 * sim.width + x] === MAT.WATER) {
          sumBot += heatQToCelsius(sim.grid.heat[109 * sim.width + x]);
          countBot++;
        }
        if (sim.grid.type[90 * sim.width + x] === MAT.WATER) {
          sumTop += heatQToCelsius(sim.grid.heat[90 * sim.width + x]);
          countTop++;
        }
      }
      contactTempAt45 = countBot > 0 ? Number((sumBot / countBot).toFixed(1)) : 0;
      upperTempAt45 = countTop > 0 ? Number((sumTop / countTop).toFixed(1)) : 0;
      if (upperTempAt45 >= 95) upperPoolMidBoil = true;
    }
  }

  // Average upper-pool temp at t=99 (y=88..94)
  let topAvg = 0;
  let topCnt = 0;
  for (let y = 88; y <= 94; y++) {
    for (let x = 87; x <= 113; x++) {
      if (sim.grid.type[y * sim.width + x] === MAT.WATER) {
        topAvg += getTempAt(sim, x, y);
        topCnt++;
      }
    }
  }
  const topTempMean = topCnt > 0 ? Number((topAvg / topCnt).toFixed(1)) : -1;

  assert.ok(steamPeak >= 5, `expected contact-line steam production >= 5, got ${steamPeak}`);
  assert.ok(contactTempAt45 >= 75, `contact layer at t=45 should be hot (>= 75C), got ${contactTempAt45}C`);
  assert.ok(!upperPoolMidBoil, `upper pool at t=45 must stay < 95C, got ${upperTempAt45}C`);
  assert.ok(topTempMean >= 0 && topTempMean < 95, `upper water layer should remain liquid < 95C, got ${topTempMean}C`);

  return { steamPeak, contactTempAt45, upperTempAt45, topTempMean };
}

function testProbabilisticTransitions() {
  // A. Probabilistic transition rate: 100 ice cells at 18 C should melt partially in 1 tick (neither 0% nor 100%)
  const simProb = new SandboxSimulation('small', 18, 0xabcdef01);
  simProb.clear();
  for (let x = 30; x < 130; x++) {
    simProb.setCell(x, 50, MAT.ICE, 18);
  }
  simProb.step();
  const waterAfter1 = countInBox(simProb, MAT.WATER, 30, 48, 129, 53);
  assert.ok(
    waterAfter1 > 0 && waterAfter1 < 50,
    `1-tick ice melt at 18C should be probabilistic (0 < n < 50), got ${waterAfter1}`
  );

  // B. SALT_WATER boils into STEAM + SALT precipitate
  const simSalt = new SandboxSimulation('small', 22, 0x13572468);
  simSalt.clear();
  for (let x = 50; x <= 100; x++) {
    simSalt.setCell(x, 70, MAT.SALT_WATER, 180);
  }
  let saltSeen = 0;
  let steamSeen = 0;
  for (let t = 0; t < 40; t++) {
    simSalt.step();
    saltSeen = Math.max(saltSeen, countInBox(simSalt, MAT.SALT, 0, 0, simSalt.width - 1, simSalt.height - 1));
    steamSeen = Math.max(steamSeen, countInBox(simSalt, MAT.STEAM, 0, 0, simSalt.width - 1, simSalt.height - 1));
  }
  assert.ok(saltSeen > 0, `expected SALT_WATER boiling to leave SALT precipitate`);
  assert.ok(steamSeen > 0, `expected SALT_WATER boiling to emit STEAM`);

  // C. LAVA quenched in cold ambient WATER freezes to STONE
  const simLava = new SandboxSimulation('small', 22, 0x24681357);
  simLava.clear();
  for (let x = 60; x <= 100; x++) simLava.setCell(x, 70, MAT.AEROGEL);
  for (let y = 55; y <= 69; y++) {
    for (let x = 61; x <= 99; x++) {
      simLava.setCell(x, y, y >= 66 ? MAT.LAVA : MAT.WATER, y >= 66 ? 820 : 10);
    }
  }
  for (let t = 0; t < 240; t++) simLava.step();
  const stoneCreated = countInBox(simLava, MAT.STONE, 55, 50, 105, 72);
  assert.ok(stoneCreated >= 10, `expected quenched lava to freeze into STONE, got ${stoneCreated}`);

  // D. WATER in -20 C ambient world wakes thermally and freezes to ICE
  const simCold = new SandboxSimulation('small', -20, 0x99887766);
  simCold.clear();
  for (let x = 60; x <= 100; x++) simCold.setCell(x, 60, MAT.AEROGEL);
  for (let x = 62; x <= 98; x++) simCold.setCell(x, 59, MAT.WATER, -20);
  for (let t = 0; t < 80; t++) simCold.step();
  const iceCreated = countInBox(simCold, MAT.ICE, 55, 55, 105, 62);
  assert.ok(iceCreated >= 15, `expected water in -20C room to freeze into ICE, got ${iceCreated}`);

  // E. GALLIUM melt at >30C and refreeze <25C
  const simGa = new SandboxSimulation('small', 40, 0x44332211);
  simGa.clear();
  for (let x = 60; x <= 90; x++) simGa.setCell(x, 60, MAT.AEROGEL);
  for (let x = 65; x <= 85; x++) simGa.setCell(x, 59, MAT.GALLIUM, 45);
  for (let t = 0; t < 80; t++) simGa.step();
  const liqGa = countInBox(simGa, MAT.LIQUID_GALLIUM, 60, 50, 90, 62);
  assert.ok(liqGa >= 10, `expected warm gallium to melt into LIQUID_GALLIUM, got ${liqGa}`);

  // F. Thermal determinism under identical seeds
  const runDet = () => {
    const s = new SandboxSimulation('small', 22, 0x76543210);
    s.clear();
    for (let x = 40; x <= 90; x++) s.setCell(x, 60, MAT.METAL, x < 50 ? 1200 : 22);
    for (let x = 40; x <= 90; x++) s.setCell(x, 59, MAT.WATER, 22);
    for (let t = 0; t < 180; t++) s.step();
    return hashGridAndHeat(s);
  };
  const h1 = runDet();
  const h2 = runDet();
  assert.equal(h1, h2, 'thermal evolution must be bit-for-bit deterministic');

  return { waterAfter1, saltSeen, steamSeen, stoneCreated, iceCreated, liqGa, detHash: h1 };
}

function main() {
  const metalBar = testHeatedMetalBar();
  const borderLoss = testBorderAndAirHeatLoss();
  const iceMelt = testIceMeltsSurfaceInward();
  const waterBoil = testWaterBoilsAtContactLine();
  const transitions = testProbabilisticTransitions();

  console.log(
    JSON.stringify(
      {
        status: 'PASS',
        metalBar,
        borderLoss,
        iceMelt,
        waterBoil,
        transitions,
      },
      null,
      2
    )
  );
}

main();
