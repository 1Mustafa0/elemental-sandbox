import { PART_MIN, isShapedPlant } from './plantShape';
import { Entity, MAT, MatId, WorldSize } from '../types/sandbox';
import {
  MAT_DEFAULT_HEAT_Q,
  MAT_FLAGS,
  MAT_HAS_DEFAULT_TEMP,
  MAT_THERM_COLD_TRIG_Q,
  MAT_THERM_HOT_TRIG_Q,
  MFLAG_ELECTRONIC,
  MFLAG_THERMAL_SOURCE,
  celsiusToHeatQ,
  heatQToCelsius,
} from './materialsTable';
import { XorShift32 } from './rng';
import {
  CELL_FLAG_ACTIVE,
  CELL_FLAG_DISABLED,
  CELL_FLAG_PERSISTENT_MASK,
  CELL_FLAG_PULSE,
  CELL_FLAG_UPDATED,
  CELL_FLAG_VEL_MASK,
  CHUNK_MASK,
  CHUNK_SHIFT,
  CHUNK_SLEEP_TICKS,
  INITIAL_SPARSE_CAPACITY,
  PRESSURE_BATCH_SWAPS,
  PRESSURE_BFS_MAX_CELLS,
  WORLD_DIMS,
} from './tuning';

/**
 * Core cellular grid with:
 * - Compact per-cell storage: Uint8 type + Uint8 data + Uint8 flags + Uint8 quantized heat + Uint8 grain seed
 * - Sparse side arrays (volt, nextVolt, bus, latch, tapMat) allocated only for electronic/emitter cells
 * - 32x32 dirty-chunk sleep/wake tracking with neighbor boundary propagation
 */
export class Grid {
  /** Everything alive or loose in this world, so that people can see the other creatures. */
  public creatures?: Entity[];

  public width = 0;
  public height = 0;
  public size = 0;
  public chunksX = 0;
  public chunksY = 0;
  public numChunks = 0;

  public ambientTemp = 22;
  public ambientHeatQ: number;

  // Per-cell flat typed arrays (Uint8 per field)
  public type!: Uint8Array;
  public data!: Uint8Array;
  public flags!: Uint8Array;
  public heat!: Uint8Array;
  public nextHeat!: Uint8Array;
  public seed!: Uint8Array;
  public golScratch!: Uint8Array;

  // 32x32 dirty-chunk bookkeeping
  public chunkIdleTicks!: Uint8Array;
  public chunkDirtyNext!: Uint8Array;
  public chunkThermalActive!: Uint8Array;
  public renderRowBandDirty!: Uint8Array;

  // Sparse side structure for electronic/special cells
  public cellToSlot!: Int32Array;
  public slotCount = 0;
  public slotCap = 0;
  public slotCellIdx!: Int32Array;
  public slotVolt!: Float32Array;
  public slotNextVolt!: Float32Array;
  public slotBus!: Uint8Array;
  public slotLatch!: Uint8Array;
  public slotTapMat!: Uint8Array;

  // Preallocated portal index buffers (avoids per-tick array allocation)
  public portalACells: Int32Array = new Int32Array(256);
  public portalACount = 0;
  public portalBCells: Int32Array = new Int32Array(256);
  public portalBCount = 0;
  public mayHavePortals = false;

  // Preallocated switch floodfill scratch buffers (no Set/Array per call)
  private switchQueue!: Int32Array;
  private switchSeen!: Uint8Array;

  // Preallocated hydrostatic pressure BFS scratch buffers (stamp avoids per-probe fill(0))
  public readonly pressureQueue: Int32Array = new Int32Array(PRESSURE_BFS_MAX_CELLS);
  public readonly pressureCandLiq: Int32Array = new Int32Array(PRESSURE_BATCH_SWAPS);
  public readonly pressureCandEmpty: Int32Array = new Int32Array(PRESSURE_BATCH_SWAPS);
  /** 1 where a cell lies in a sealed cavity (refreshed by the gas pressure pass). */
  public confined!: Uint8Array;
  /** Set once any water holds dissolved acid (kept in that cell's data byte). */
  public hasSolute = false;
  public pressureSeenStamp!: Int32Array;
  public pressureStamp = 1;
  public tickPressureBaseStamp = 1;

  constructor(worldSize: WorldSize = 'medium', ambientTemp = 22, rng: XorShift32) {
    this.ambientTemp = ambientTemp;
    this.ambientHeatQ = celsiusToHeatQ(ambientTemp);
    const dims = WORLD_DIMS[worldSize];
    this.allocateDimensions(dims.w, dims.h, rng);
  }

  public setAmbientTemp(tempC: number): void {
    this.ambientTemp = tempC;
    this.ambientHeatQ = celsiusToHeatQ(tempC);
  }

  public resize(worldSize: WorldSize, rng: XorShift32): void {
    const dims = WORLD_DIMS[worldSize];
    this.allocateDimensions(dims.w, dims.h, rng);
  }

  public resizeDims(w: number, h: number, rng: XorShift32): void {
    this.allocateDimensions(w, h, rng);
  }

  private allocateDimensions(w: number, h: number, rng: XorShift32): void {
    this.width = w;
    this.height = h;
    this.size = w * h;
    this.chunksX = (w + CHUNK_MASK) >> CHUNK_SHIFT;
    this.chunksY = (h + CHUNK_MASK) >> CHUNK_SHIFT;
    this.numChunks = this.chunksX * this.chunksY;

    this.type = new Uint8Array(this.size);
    this.data = new Uint8Array(this.size);
    this.flags = new Uint8Array(this.size);
    this.heat = new Uint8Array(this.size);
    this.nextHeat = new Uint8Array(this.size);
    this.seed = new Uint8Array(this.size);
    this.golScratch = new Uint8Array(this.size);

    this.chunkIdleTicks = new Uint8Array(this.numChunks);
    this.chunkDirtyNext = new Uint8Array(this.numChunks);
    this.chunkThermalActive = new Uint8Array(this.numChunks);
    this.renderRowBandDirty = new Uint8Array(this.chunksY);

    this.cellToSlot = new Int32Array(this.size);
    this.switchQueue = new Int32Array(this.size);
    this.switchSeen = new Uint8Array(this.size);
    this.pressureSeenStamp = new Int32Array(this.size);
    this.pressureStamp = 1;

    this.initSparseStorage(INITIAL_SPARSE_CAPACITY);
    this.clear(rng);
  }

  private initSparseStorage(cap: number): void {
    this.slotCap = cap;
    this.slotCount = 0;
    this.slotCellIdx = new Int32Array(cap);
    this.slotVolt = new Float32Array(cap);
    this.slotNextVolt = new Float32Array(cap);
    this.slotBus = new Uint8Array(cap);
    this.slotLatch = new Uint8Array(cap);
    this.slotTapMat = new Uint8Array(cap);
  }

  private growSparseStorage(): void {
    const newCap = this.slotCap * 2;
    const nextCellIdx = new Int32Array(newCap);
    const nextVolt = new Float32Array(newCap);
    const nextNextVolt = new Float32Array(newCap);
    const nextBus = new Uint8Array(newCap);
    const nextLatch = new Uint8Array(newCap);
    const nextTapMat = new Uint8Array(newCap);

    nextCellIdx.set(this.slotCellIdx);
    nextVolt.set(this.slotVolt);
    nextNextVolt.set(this.slotNextVolt);
    nextBus.set(this.slotBus);
    nextLatch.set(this.slotLatch);
    nextTapMat.set(this.slotTapMat);

    this.slotCap = newCap;
    this.slotCellIdx = nextCellIdx;
    this.slotVolt = nextVolt;
    this.slotNextVolt = nextNextVolt;
    this.slotBus = nextBus;
    this.slotLatch = nextLatch;
    this.slotTapMat = nextTapMat;
  }

  public clear(rng: XorShift32): void {
    this.ambientHeatQ = celsiusToHeatQ(this.ambientTemp);
    this.type.fill(MAT.EMPTY);
    this.data.fill(0);
    this.flags.fill(0);
    this.heat.fill(this.ambientHeatQ);
    this.nextHeat.fill(this.ambientHeatQ);
    this.cellToSlot.fill(-1);
    this.slotCount = 0;
    this.portalACount = 0;
    this.portalBCount = 0;
    this.pressureSeenStamp.fill(0);
    this.pressureStamp = 1;
    this.tickPressureBaseStamp = 1;

    for (let i = 0; i < this.size; i++) {
      this.seed[i] = rng.nextInt(255);
    }

    this.wakeAllChunks();
  }

  public beginPressureTick(): void {
    this.tickPressureBaseStamp = this.nextPressureStamp();
  }

  public nextPressureStamp(): number {
    this.pressureStamp++;
    if (this.pressureStamp >= 0x7ffffff0) {
      this.pressureSeenStamp.fill(0);
      this.pressureStamp = 1;
      this.tickPressureBaseStamp = 1;
    }
    return this.pressureStamp;
  }

  public inBounds(x: number, y: number): boolean {
    return x >= 0 && x < this.width && y >= 0 && y < this.height;
  }

  public idx(x: number, y: number): number {
    return y * this.width + x;
  }

  // ======================== DIRTY CHUNK HELPERS ========================

  public wakeAllChunks(): void {
    this.chunkIdleTicks.fill(0);
    this.chunkDirtyNext.fill(1);
    this.chunkThermalActive.fill(1);
    this.renderRowBandDirty.fill(1);
  }

  public wakeThermalCell(x: number, y: number): void {
    const cx = x >> CHUNK_SHIFT;
    const cy = y >> CHUNK_SHIFT;
    const lx = x & CHUNK_MASK;
    const ly = y & CHUNK_MASK;
    const cIdx = cy * this.chunksX + cx;
    this.chunkThermalActive[cIdx] = 1;
    if (lx === 0 && cx > 0) this.chunkThermalActive[cIdx - 1] = 1;
    if (lx === CHUNK_MASK && cx < this.chunksX - 1) this.chunkThermalActive[cIdx + 1] = 1;
    if (ly === 0 && cy > 0) this.chunkThermalActive[cIdx - this.chunksX] = 1;
    if (ly === CHUNK_MASK && cy < this.chunksY - 1) this.chunkThermalActive[cIdx + this.chunksX] = 1;
  }

  /** Marks chunk (and adjacent neighbor chunks if cell is on a 32x32 border) dirty for next tick and immediately awake. */
  public wakeCell(x: number, y: number): void {
    const cx = x >> CHUNK_SHIFT;
    const cy = y >> CHUNK_SHIFT;
    const lx = x & CHUNK_MASK;
    const ly = y & CHUNK_MASK;
    const cIdx = cy * this.chunksX + cx;

    this.chunkDirtyNext[cIdx] = 1;
    this.chunkIdleTicks[cIdx] = 0;
    // The renderer must see this change even if the chunk is asleep again by the next frame.
    this.renderRowBandDirty[cy] = 1;

    // ~88% of cells are strictly inside the 32x32 chunk and cannot touch neighbor chunks
    if (lx > 0 && lx < CHUNK_MASK && ly > 0 && ly < CHUNK_MASK) return;
    this.wakeNeighborChunks(cx, cy, lx, ly, cIdx);
  }

  private wakeNeighborChunks(cx: number, cy: number, lx: number, ly: number, cIdx: number): void {
    const chunksX = this.chunksX;
    const dirty = this.chunkDirtyNext;
    const idle = this.chunkIdleTicks;
    const wLeft = lx === 0 && cx > 0;
    const wRight = lx === CHUNK_MASK && cx < chunksX - 1;
    const wUp = ly === 0 && cy > 0;
    const wDown = ly === CHUNK_MASK && cy < this.chunksY - 1;

    if (wLeft) {
      dirty[cIdx - 1] = 1;
      idle[cIdx - 1] = 0;
    }
    if (wRight) {
      dirty[cIdx + 1] = 1;
      idle[cIdx + 1] = 0;
    }
    if (wUp) {
      dirty[cIdx - chunksX] = 1;
      idle[cIdx - chunksX] = 0;
    }
    if (wDown) {
      dirty[cIdx + chunksX] = 1;
      idle[cIdx + chunksX] = 0;
    }
    if (wLeft && wUp) {
      const ni = cIdx - chunksX - 1;
      dirty[ni] = 1;
      idle[ni] = 0;
    }
    if (wRight && wUp) {
      const ni = cIdx - chunksX + 1;
      dirty[ni] = 1;
      idle[ni] = 0;
    }
    if (wLeft && wDown) {
      const ni = cIdx + chunksX - 1;
      dirty[ni] = 1;
      idle[ni] = 0;
    }
    if (wRight && wDown) {
      const ni = cIdx + chunksX + 1;
      dirty[ni] = 1;
      idle[ni] = 0;
    }
  }

  public wakeIdx(i: number): void {
    const x = i % this.width;
    const y = (i / this.width) | 0;
    this.wakeCell(x, y);
  }

  /** Advance chunk sleep counters at tick start; clears per-tick flags ONLY inside awake chunks. */
  public beginTickChunks(): void {
    const w = this.width;
    const h = this.height;
    const chunksX = this.chunksX;
    const chunksY = this.chunksY;
    const flags = this.flags;
    const dirty = this.chunkDirtyNext;
    const idle = this.chunkIdleTicks;
    const clearMask = ~(CELL_FLAG_UPDATED | CELL_FLAG_DISABLED);

    for (let cy = 0; cy < chunksY; cy++) {
      const y0 = cy << CHUNK_SHIFT;
      const y1 = Math.min(h, y0 + 32);
      const chunkRow = cy * chunksX;
      for (let cx = 0; cx < chunksX; cx++) {
        const cIdx = chunkRow + cx;
        if (dirty[cIdx] !== 0) {
          idle[cIdx] = 0;
          dirty[cIdx] = 0;
        } else if (idle[cIdx] < CHUNK_SLEEP_TICKS) {
          idle[cIdx]++;
        }

        if (idle[cIdx] < CHUNK_SLEEP_TICKS) {
          const x0 = cx << CHUNK_SHIFT;
          const x1 = Math.min(w, x0 + 32);
          for (let y = y0; y < y1; y++) {
            const row = y * w;
            for (let x = x0; x < x1; x++) {
              flags[row + x] &= clearMask;
            }
          }
        }
      }
    }
  }

  public isChunkAwake(cx: number, cy: number): boolean {
    return this.chunkIdleTicks[cy * this.chunksX + cx] < CHUNK_SLEEP_TICKS;
  }

  public getActiveChunkCount(): number {
    let count = 0;
    for (let c = 0; c < this.numChunks; c++) {
      if (this.chunkIdleTicks[c] < CHUNK_SLEEP_TICKS) count++;
    }
    return count;
  }

  // ======================== SPARSE SIDE-STORE HELPERS ========================

  public needsPersistentSparseSlot(id: MatId): boolean {
    return (MAT_FLAGS[id] & MFLAG_ELECTRONIC) !== 0 || id === MAT.TAP || id === MAT.GOO;
  }

  public ensureSparseSlot(cellIdx: number): number {
    let slot = this.cellToSlot[cellIdx];
    if (slot !== -1) return slot;
    if (this.slotCount >= this.slotCap) {
      this.growSparseStorage();
    }
    slot = this.slotCount++;
    this.cellToSlot[cellIdx] = slot;
    this.slotCellIdx[slot] = cellIdx;
    this.slotVolt[slot] = 0;
    this.slotNextVolt[slot] = 0;
    this.slotBus[slot] = 0;
    this.slotLatch[slot] = 0;
    this.slotTapMat[slot] = 0;
    return slot;
  }

  public releaseSparseSlot(cellIdx: number): void {
    const slot = this.cellToSlot[cellIdx];
    if (slot === -1) return;
    const last = --this.slotCount;
    if (slot !== last) {
      const movedCell = this.slotCellIdx[last];
      this.slotCellIdx[slot] = movedCell;
      this.slotVolt[slot] = this.slotVolt[last];
      this.slotNextVolt[slot] = this.slotNextVolt[last];
      this.slotBus[slot] = this.slotBus[last];
      this.slotLatch[slot] = this.slotLatch[last];
      this.slotTapMat[slot] = this.slotTapMat[last];
      this.cellToSlot[movedCell] = slot;
    }
    this.cellToSlot[cellIdx] = -1;
  }

  public getVolt(cellIdx: number): number {
    const s = this.cellToSlot[cellIdx];
    return s === -1 ? 0 : this.slotVolt[s];
  }

  public setVolt(cellIdx: number, v: number): void {
    if (v <= 0) {
      const s = this.cellToSlot[cellIdx];
      if (s !== -1 && this.slotVolt[s] !== 0) {
        this.slotVolt[s] = 0;
        this.renderRowBandDirty[((cellIdx / this.width) | 0) >> CHUNK_SHIFT] = 1;
      }
      return;
    }
    const s = this.ensureSparseSlot(cellIdx);
    if (this.slotVolt[s] !== v) {
      this.slotVolt[s] = v;
      this.renderRowBandDirty[((cellIdx / this.width) | 0) >> CHUNK_SHIFT] = 1;
    }
  }

  public getBus(cellIdx: number): number {
    const s = this.cellToSlot[cellIdx];
    return s === -1 ? 0 : this.slotBus[s];
  }

  public setBus(cellIdx: number, val: number): void {
    const s = this.ensureSparseSlot(cellIdx);
    const masked = val & 255;
    if (this.slotBus[s] !== masked) {
      this.slotBus[s] = masked;
      this.renderRowBandDirty[((cellIdx / this.width) | 0) >> CHUNK_SHIFT] = 1;
    }
  }

  public getLatch(cellIdx: number): number {
    const s = this.cellToSlot[cellIdx];
    return s === -1 ? 0 : this.slotLatch[s];
  }

  public setLatch(cellIdx: number, val: number): void {
    const s = this.ensureSparseSlot(cellIdx);
    this.slotLatch[s] = val & 255;
  }

  public getTapMat(cellIdx: number): MatId {
    const s = this.cellToSlot[cellIdx];
    return s === -1 ? 0 : this.slotTapMat[s];
  }

  public setTapMat(cellIdx: number, matId: MatId): void {
    if (matId === 0) {
      const s = this.cellToSlot[cellIdx];
      if (s !== -1) this.slotTapMat[s] = 0;
      return;
    }
    const s = this.ensureSparseSlot(cellIdx);
    this.slotTapMat[s] = matId & 255;
  }

  public recordPortal(cellIdx: number, id: MatId): void {
    if (id === MAT.PORTAL_A) {
      if (this.portalACount >= this.portalACells.length) {
        const next = new Int32Array(this.portalACells.length * 2);
        next.set(this.portalACells);
        this.portalACells = next;
      }
      this.portalACells[this.portalACount++] = cellIdx;
    } else if (id === MAT.PORTAL_B) {
      if (this.portalBCount >= this.portalBCells.length) {
        const next = new Int32Array(this.portalBCells.length * 2);
        next.set(this.portalBCells);
        this.portalBCells = next;
      }
      this.portalBCells[this.portalBCount++] = cellIdx;
    }
  }

  // ======================== CELL MUTATION HELPERS ========================

  public setCell(
    x: number,
    y: number,
    id: MatId,
    rng: XorShift32,
    customTempC?: number,
    tapSourceId?: MatId
  ): void {
    if (!this.inBounds(x, y)) return;
    const i = y * this.width + x;
    this.type[i] = id;
    if (customTempC !== undefined) {
      this.heat[i] = celsiusToHeatQ(customTempC);
    } else if (MAT_HAS_DEFAULT_TEMP[id]) {
      this.heat[i] = MAT_DEFAULT_HEAT_Q[id];
    } else {
      this.heat[i] = this.ambientHeatQ;
    }

    // shaped plants start unmarked: their parts live in the top of the grain range
    if (isShapedPlant(id) && this.seed[i] >= PART_MIN) this.seed[i] -= 100;

    // Reset data & flags cleanly
    this.data[i] = 0;
    this.flags[i] &= ~(CELL_FLAG_PULSE | CELL_FLAG_ACTIVE | CELL_FLAG_VEL_MASK);

    if (id === MAT.FIRE) {
      this.data[i] = 18 + rng.nextInt(26);
    } else if (id === MAT.BLUE_FIRE) {
      this.data[i] = 22 + rng.nextInt(28);
    } else if (id === MAT.SMOKE) {
      this.data[i] = 75 + rng.nextInt(65);
    } else if (id === MAT.LIGHTNING) {
      this.data[i] = 6;
    }

    if (tapSourceId && tapSourceId > 0) {
      const slot = this.ensureSparseSlot(i);
      this.slotVolt[slot] = 0;
      this.slotNextVolt[slot] = 0;
      this.slotBus[slot] = 0;
      this.slotLatch[slot] = 0;
      this.slotTapMat[slot] = tapSourceId & 255;
    } else if (this.needsPersistentSparseSlot(id)) {
      const slot = this.ensureSparseSlot(i);
      this.slotVolt[slot] = 0;
      this.slotNextVolt[slot] = 0;
      this.slotBus[slot] = 0;
      this.slotLatch[slot] = 0;
      this.slotTapMat[slot] = 0;
    } else if (this.cellToSlot[i] !== -1) {
      this.releaseSparseSlot(i);
    }

    this.wakeCell(x, y);
    const hq = this.heat[i];
    if (
      hq !== this.ambientHeatQ ||
      (MAT_FLAGS[id] & MFLAG_THERMAL_SOURCE) !== 0 ||
      hq >= MAT_THERM_HOT_TRIG_Q[id] ||
      hq <= MAT_THERM_COLD_TRIG_Q[id]
    ) {
      this.wakeThermalCell(x, y);
    }
  }

  public eraseCell(x: number, y: number): void {
    if (!this.inBounds(x, y)) return;
    const i = y * this.width + x;
    this.type[i] = MAT.EMPTY;
    this.data[i] = 0;
    this.flags[i] = 0;
    this.heat[i] = this.ambientHeatQ;
    if (this.cellToSlot[i] !== -1) {
      this.releaseSparseSlot(i);
    }
    this.wakeCell(x, y);
  }

  public swapCellsXY(ax: number, ay: number, a: number, bx: number, by: number, b: number): void {
    const tType = this.type[a];
    const tData = this.data[a];
    const tHeat = this.heat[a];
    const bHeat = this.heat[b];
    const tSeed = this.seed[a];
    const tFlags = this.flags[a] & CELL_FLAG_PERSISTENT_MASK;
    const bFlags = this.flags[b] & CELL_FLAG_PERSISTENT_MASK;

    this.type[a] = this.type[b];
    this.data[a] = this.data[b];
    this.heat[a] = bHeat;
    this.seed[a] = this.seed[b];
    this.flags[a] = bFlags | CELL_FLAG_UPDATED;

    this.type[b] = tType;
    this.data[b] = tData;
    this.heat[b] = tHeat;
    this.seed[b] = tSeed;
    this.flags[b] = tFlags | CELL_FLAG_UPDATED;

    if (this.slotCount > 0) {
      const sa = this.cellToSlot[a];
      const sb = this.cellToSlot[b];
      if (sa !== -1 || sb !== -1) {
        this.cellToSlot[a] = sb;
        this.cellToSlot[b] = sa;
        if (sa !== -1) this.slotCellIdx[sa] = b;
        if (sb !== -1) this.slotCellIdx[sb] = a;
      }
    }

    this.wakeCell(ax, ay);
    this.wakeCell(bx, by);
    const ambQ = this.ambientHeatQ;
    if (bHeat !== ambQ) this.wakeThermalCell(ax, ay);
    if (tHeat !== ambQ) this.wakeThermalCell(bx, by);
  }

  public swapCells(a: number, b: number): void {
    const ax = a % this.width;
    const ay = (a / this.width) | 0;
    const bx = b % this.width;
    const by = (b / this.width) | 0;
    this.swapCellsXY(ax, ay, a, bx, by, b);
  }

  public toggleSwitchAt(cx: number, cy: number, radius = 3): { toggled: boolean; on: boolean } {
    this.switchSeen.fill(0);
    let qLen = 0;

    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!this.inBounds(nx, ny)) continue;
        const i = ny * this.width + nx;
        if (this.type[i] === MAT.SWITCH && !this.switchSeen[i]) {
          this.switchSeen[i] = 1;
          this.switchQueue[qLen++] = i;
        }
      }
    }

    if (qLen === 0) return { toggled: false, on: false };
    const targetState = this.data[this.switchQueue[0]] > 0 ? 0 : 1;
    let toggled = false;
    const w = this.width;
    const h = this.height;

    while (qLen > 0) {
      const i = this.switchQueue[--qLen];
      this.data[i] = targetState;
      const x = i % w;
      const y = (i / w) | 0;
      this.wakeCell(x, y);
      toggled = true;

      if (x + 1 < w && this.type[i + 1] === MAT.SWITCH && !this.switchSeen[i + 1]) {
        this.switchSeen[i + 1] = 1;
        this.switchQueue[qLen++] = i + 1;
      }
      if (x > 0 && this.type[i - 1] === MAT.SWITCH && !this.switchSeen[i - 1]) {
        this.switchSeen[i - 1] = 1;
        this.switchQueue[qLen++] = i - 1;
      }
      if (y + 1 < h && this.type[i + w] === MAT.SWITCH && !this.switchSeen[i + w]) {
        this.switchSeen[i + w] = 1;
        this.switchQueue[qLen++] = i + w;
      }
      if (y > 0 && this.type[i - w] === MAT.SWITCH && !this.switchSeen[i - w]) {
        this.switchSeen[i - w] = 1;
        this.switchQueue[qLen++] = i - w;
      }
    }

    return { toggled, on: targetState > 0 };
  }

  public getTempC(i: number): number {
    return heatQToCelsius(this.heat[i]);
  }

  public addHeatC(i: number, deltaC: number): void {
    const cur = heatQToCelsius(this.heat[i]);
    this.heat[i] = celsiusToHeatQ(cur + deltaC);
    const x = i % this.width;
    const y = (i / this.width) | 0;
    this.wakeThermalCell(x, y);
  }

  /** Deterministic FNV-1a 32-bit state hash across grid, sparse electronics, entities, and RNG seed. */
  public hashState(entities: readonly Entity[], rngSeed: number): number {
    let h = 2166136261 >>> 0;
    const mix = (v: number) => {
      h ^= v & 0xff;
      h = Math.imul(h, 16777619) >>> 0;
    };
    const mix32 = (v: number) => {
      mix(v);
      mix(v >>> 8);
      mix(v >>> 16);
      mix(v >>> 24);
    };

    mix32(this.width);
    mix32(this.height);
    mix32(rngSeed);

    for (let i = 0; i < this.size; i++) {
      mix(this.type[i]);
      mix(this.data[i]);
      mix(this.heat[i]);
      mix(this.flags[i] & CELL_FLAG_PERSISTENT_MASK);
    }

    mix32(this.slotCount);
    for (let s = 0; s < this.slotCount; s++) {
      mix32(this.slotCellIdx[s]);
      mix32(Math.round(this.slotVolt[s] * 1000));
      mix(this.slotBus[s]);
      mix(this.slotLatch[s]);
      mix(this.slotTapMat[s]);
    }

    mix32(entities.length);
    for (let k = 0; k < entities.length; k++) {
      const e = entities[k];
      mix32(e.id);
      mix32(Math.round(e.x * 1000));
      mix32(Math.round(e.y * 1000));
      mix32(Math.round(e.vx * 1000));
      mix32(Math.round(e.vy * 1000));
      mix32(e.timer);
      mix(e.dir & 0xff);
      if (e.body) {
        const bp = e.body.pts;
        for (let q = 0; q < bp.length; q++) {
          mix32(Math.round(bp[q].x * 1000));
          mix32(Math.round(bp[q].y * 1000));
        }
        mix32(Math.round(e.body.health * 100));
      }
    }

    return h >>> 0;
  }
}
