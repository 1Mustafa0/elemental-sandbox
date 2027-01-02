import { Entity, MAT, MatId } from '../types/sandbox';
import { Grid } from './grid';
import { soundEvents } from './audio';
import {
  MAT_FLAGS,
  MAT_STATE,
  MFLAG_BUS_NODE,
  MFLAG_BUS_PASSABLE,
  MFLAG_DEFINED,
  MFLAG_ELECTRONIC,
  MFLAG_WIRE_CONDUCTOR,
  STATE_ENTITY,
  STATE_LIQUID,
  STATE_POWDER,
  STATE_SOLID,
  STATE_TOOL,
  heatQToCelsius,
} from './materialsTable';
import { XorShift32 } from './rng';
import {
  CELL_FLAG_DISABLED,
  CELL_FLAG_PULSE,
  LOGIC_HIGH_VOLT,
  MANUAL_PULSE_CUTOFF,
  MANUAL_PULSE_DECAY,
  MAX_ARC_POINTS,
  MAX_LASER_RAYS,
  MAX_TESLA_ARCS,
  WIRE_MIN_VOLT,
} from './tuning';

export interface LaserRay {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface TeslaArc {
  pts: [number, number][];
}

export interface ElectronicHooks {
  onSpark?: () => void;
  spawnEntity: (kind: Entity['kind'], x: number, y: number, vx?: number, vy?: number) => Entity | null;
  entities: Entity[];
  spawnSpark?: (x: number, y: number, vx: number, vy: number, life?: number, r?: number, g?: number, b?: number) => void;
  spawnTracer?: (x1: number, y1: number, x2: number, y2: number, life?: number, r?: number, g?: number, b?: number) => void;
}

function isWireConductor(id: MatId): boolean {
  return (MAT_FLAGS[id] & MFLAG_WIRE_CONDUCTOR) !== 0;
}

function isBusNode(id: MatId): boolean {
  return (MAT_FLAGS[id] & MFLAG_BUS_NODE) !== 0;
}

function isBusPassable(id: MatId): boolean {
  return (MAT_FLAGS[id] & MFLAG_BUS_PASSABLE) !== 0;
}

function isElectronic(id: MatId): boolean {
  return (MAT_FLAGS[id] & MFLAG_ELECTRONIC) !== 0;
}

/**
 * Sparse electronics solver with preallocated scratch buffers (zero per-tick allocations).
 */
// Laser directions, clockwise from right: right, down-right, down, down-left, left, up-left, up, up-right
export const LASER_DX = new Int8Array([1, 1, 0, -1, -1, -1, 0, 1]);
export const LASER_DY = new Int8Array([0, 1, 1, 1, 0, -1, -1, -1]);

/**
 * The bus cell feeding a part from the left (step 1) or above (step one row), looking back
 * through the rest of the part's own cells so that one drawn with a thick brush still works.
 */
function behind(grid: Grid, i: number, step: number, room: number): number {
  const part = grid.type[i];
  for (let k = 1; k <= room; k++) {
    const j = i - k * step;
    if (grid.type[j] !== part) return isBusPassable(grid.type[j]) ? j : -1;
  }
  return -1;
}

export class ElectronicsSolver {
  private size = 0;

  // Scratch buffers allocated once per world size
  private queuePacked = new Int32Array(0);
  private queueVolt = new Float32Array(0);
  private wireVisitedH = new Uint8Array(0);
  private wireVisitedV = new Uint8Array(0);
  private busVisitedH = new Uint8Array(0);
  private busVisitedV = new Uint8Array(0);
  private busQueue = new Int32Array(0);
  private compCells = new Int32Array(0);
  private gateInputs = new Int32Array(4);
  private wireInputs = new Float32Array(4);

  // Preallocated render overlay pools (arrays keep zero churn after warmup)
  public laserRays: LaserRay[] = [];
  public teslaArcs: TeslaArc[] = [];
  private rayPool: LaserRay[] = [];
  private arcPool: TeslaArc[] = [];

  constructor(size: number) {
    this.resize(size);
    for (let i = 0; i < MAX_LASER_RAYS; i++) {
      this.rayPool.push({ x1: 0, y1: 0, x2: 0, y2: 0 });
    }
    for (let i = 0; i < MAX_TESLA_ARCS; i++) {
      const pts: [number, number][] = [];
      for (let p = 0; p < MAX_ARC_POINTS; p++) pts.push([0, 0]);
      this.arcPool.push({ pts });
    }
  }

  public resize(size: number): void {
    if (this.size === size) return;
    this.size = size;
    this.queuePacked = new Int32Array(size * 2);
    this.queueVolt = new Float32Array(size * 2);
    this.wireVisitedH = new Uint8Array(size);
    this.wireVisitedV = new Uint8Array(size);
    this.busVisitedH = new Uint8Array(size);
    this.busVisitedV = new Uint8Array(size);
    this.busQueue = new Int32Array(size);
    this.compCells = new Int32Array(size);
  }

  public clearOverlays(): void {
    this.laserRays.length = 0;
    this.teslaArcs.length = 0;
  }

  public pushLaserRay(x1: number, y1: number, x2: number, y2: number): void {
    if (this.laserRays.length >= MAX_LASER_RAYS) return;
    const r = this.rayPool[this.laserRays.length];
    r.x1 = x1;
    r.y1 = y1;
    r.x2 = x2;
    r.y2 = y2;
    this.laserRays.push(r);
  }

  public spawnLightningBolt(
    grid: Grid,
    rng: XorShift32,
    sx: number,
    sy: number,
    maxSteps = 55,
    power = 24,
    hooks?: ElectronicHooks
  ): void {
    let x = sx;
    let y = sy;
    const w = grid.width;
    const arcIdx = this.teslaArcs.length;
    const canRecord = arcIdx < MAX_TESLA_ARCS;
    const arc = canRecord ? this.arcPool[arcIdx] : null;
    if (arc) {
      arc.pts.length = 0;
      arc.pts.push([x, y]);
    }
    let steps = 0;

    while (steps < maxSteps && grid.inBounds(x, y)) {
      steps++;
      const i = y * w + x;
      const id = grid.type[i];
      if (grid.getTempC(i) < 1400) {
        grid.heat[i] = 224; // ~1400 C
      }

      if (id === MAT.NEON || id === MAT.NITROGEN_GAS) {
        grid.setVolt(i, power);
      }
      if (isWireConductor(id)) {
        grid.setVolt(i, power);
        grid.flags[i] |= CELL_FLAG_PULSE;
      }

      const mflags = MAT_FLAGS[id];
      if ((mflags & 3) !== 0) {
        // flammable or explosive
        grid.heat[i] = 234; // ~1800 C
      }

      grid.wakeCell(x, y);

      if (
        id !== MAT.EMPTY &&
        id !== MAT.NEON &&
        id !== MAT.NITROGEN_GAS &&
        id !== MAT.GLASS &&
        steps > 4
      ) {
        if (!isWireConductor(id) && rng.chance(0.45)) {
          break;
        }
      }

      let bestDx = rng.nextInt(3) - 1;
      let bestDy = 1;
      let foundCond = false;

      for (let oy = 0; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          if (ox === 0 && oy === 0) continue;
          const nx = x + ox;
          const ny = y + oy;
          if (!grid.inBounds(nx, ny)) continue;
          const nid = grid.type[ny * w + nx];
          if (
            nid === MAT.METAL ||
            nid === MAT.COPPER ||
            nid === MAT.WIRE ||
            nid === MAT.WATER
          ) {
            bestDx = ox > 0 ? 1 : ox < 0 ? -1 : 0;
            bestDy = oy > 0 ? 1 : oy < 0 ? -1 : 0;
            foundCond = true;
            break;
          }
        }
        if (foundCond) break;
      }

      x += bestDx;
      y += bestDy;
      if (arc && arc.pts.length < MAX_ARC_POINTS) {
        arc.pts.push([x, y]);
      }
    }

    if (arc && arc.pts.length > 1) {
      this.teslaArcs.push(arc);
      hooks?.onSpark?.();
      if (hooks?.spawnSpark) {
        const endPt = arc.pts[arc.pts.length - 1];
        for (let k = 0; k < 5; k++) {
          const ang = rng.nextFloat() * Math.PI * 2;
          const spd = 0.7 + rng.nextFloat() * 1.9;
          hooks.spawnSpark(
            endPt[0],
            endPt[1],
            Math.cos(ang) * spd,
            Math.sin(ang) * spd - 0.3,
            10 + rng.nextInt(10),
            0.65,
            0.88,
            1.0
          );
        }
      }
    }
  }

  public solve(
    grid: Grid,
    rng: XorShift32,
    tickCount: number,
    hooks: ElectronicHooks
  ): void {
    // Fast early-out: if no sparse electronic/conductor/tap slots exist, skip completely!
    if (grid.slotCount === 0) return;

    const w = grid.width;
    const h = grid.height;
    const oscOn = ((tickCount >> 4) & 1) === 0;

    // Reset nextVolt only for existing sparse slots
    for (let s = 0; s < grid.slotCount; s++) {
      const ci = grid.slotCellIdx[s];
      if ((grid.flags[ci] & CELL_FLAG_PULSE) !== 0) {
        const decayed = grid.slotVolt[s] * MANUAL_PULSE_DECAY;
        if (decayed < MANUAL_PULSE_CUTOFF) {
          grid.flags[ci] &= ~CELL_FLAG_PULSE;
          grid.slotNextVolt[s] = 0;
        } else {
          grid.slotNextVolt[s] = decayed;
        }
      } else {
        grid.slotNextVolt[s] = 0;
      }
    }

    // Step A: Powered Disablers mark 3x3 neighbors DISABLED
    for (let s = 0; s < grid.slotCount; s++) {
      const ci = grid.slotCellIdx[s];
      if (grid.type[ci] === MAT.DISABLER && grid.slotVolt[s] >= LOGIC_HIGH_VOLT) {
        const x = ci % w;
        const y = (ci / w) | 0;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const nx = x + ox;
            const ny = y + oy;
            if (grid.inBounds(nx, ny)) {
              const ni = ny * w + nx;
              grid.flags[ni] |= CELL_FLAG_DISABLED;
              grid.wakeCell(nx, ny);
            }
          }
        }
      }
    }

    // Step B: Wire propagation BFS over connected conductors (with sparse slot creation only when energized)
    this.wireVisitedH.fill(0);
    this.wireVisitedV.fill(0);
    let qLen = 0;

    const enqueue = (ni: number, mode: number, v: number) => {
      if (v <= WIRE_MIN_VOLT) return;
      const slot = grid.ensureSparseSlot(ni);
      if (mode === 1) {
        if (this.wireVisitedH[ni] && grid.slotNextVolt[slot] >= v) return;
        this.wireVisitedH[ni] = 1;
      } else if (mode === 2) {
        if (this.wireVisitedV[ni] && grid.slotNextVolt[slot] >= v) return;
        this.wireVisitedV[ni] = 1;
      } else {
        if (grid.slotNextVolt[slot] >= v - 0.05) return;
      }
      if (v > grid.slotNextVolt[slot]) {
        grid.slotNextVolt[slot] = v;
      }
      if (qLen < this.queuePacked.length) {
        this.queuePacked[qLen] = (ni << 2) | mode;
        this.queueVolt[qLen] = v;
        qLen++;
      }
    };

    const gatherInputVolts = (x: number, y: number): number => {
      let count = 0;
      if (x > 0 && isWireConductor(grid.type[y * w + (x - 1)])) {
        this.wireInputs[count++] = grid.getVolt(y * w + (x - 1));
      }
      if (y > 0 && isWireConductor(grid.type[(y - 1) * w + x])) {
        this.wireInputs[count++] = grid.getVolt((y - 1) * w + x);
      }
      if (count === 0) {
        if (x < w - 1 && isWireConductor(grid.type[y * w + (x + 1)])) {
          this.wireInputs[count++] = grid.getVolt(y * w + (x + 1));
        }
        if (y < h - 1 && isWireConductor(grid.type[(y + 1) * w + x])) {
          this.wireInputs[count++] = grid.getVolt((y + 1) * w + x);
        }
      }
      return count;
    };

    // Seed sources from existing sparse slots (note: snapshot slotCount since enqueue may add slots for wet conductors)
    const initialSlotCount = grid.slotCount;
    for (let s = 0; s < initialSlotCount; s++) {
      const i = grid.slotCellIdx[s];
      const id = grid.type[i];
      const x = i % w;
      const y = (i / w) | 0;

      if (id === MAT.BATTERY_12V) {
        enqueue(i, 0, 12);
      } else if (id === MAT.BATTERY_24V) {
        enqueue(i, 0, 24);
      } else if (id === MAT.BATTERY_5V) {
        enqueue(i, 0, 5);
      } else if (id === MAT.OSCILLATOR) {
        grid.wakeCell(x, y);
        if (oscOn) enqueue(i, 0, 5);
      } else if (id === MAT.STEAM_ENGINE) {
        let steamCount = 0;
        for (let oy = -2; oy <= 2; oy++) {
          for (let ox = -2; ox <= 2; ox++) {
            const nx = x + ox;
            const ny = y + oy;
            if (grid.inBounds(nx, ny) && grid.type[ny * w + nx] === MAT.STEAM) {
              steamCount++;
            }
          }
        }
        if (steamCount > 0) {
          enqueue(i, 0, Math.min(24, steamCount * 4.5));
        }
      } else if ((grid.flags[i] & CELL_FLAG_PULSE) !== 0 && isWireConductor(id)) {
        // Pulse cells (charge tool, lightning, decoder pins) seed the BFS: clear their pre-set value
        // first, otherwise enqueue() sees it as already visited and the pulse never spreads.
        const pv = grid.slotNextVolt[s];
        grid.slotNextVolt[s] = 0;
        enqueue(i, 0, pv);
      } else if (id === MAT.REGULATOR) {
        const cnt = gatherInputVolts(x, y);
        let anyOn = false;
        for (let k = 0; k < cnt; k++) {
          if (this.wireInputs[k] >= 1) {
            anyOn = true;
            break;
          }
        }
        if (anyOn) {
          grid.slotNextVolt[s] = 5;
          if (x < w - 1 && isWireConductor(grid.type[i + 1])) enqueue(i + 1, 1, 5);
          if (y < h - 1 && isWireConductor(grid.type[i + w])) enqueue(i + w, 2, 5);
        }
      } else if (
        id === MAT.GATE_AND ||
        id === MAT.GATE_OR ||
        id === MAT.GATE_XOR ||
        id === MAT.GATE_NOT
      ) {
        const cnt = gatherInputVolts(x, y);
        if (cnt > 0) {
          let highs = 0;
          for (let k = 0; k < cnt; k++) {
            if (this.wireInputs[k] >= LOGIC_HIGH_VOLT) highs++;
          }
          let out = 0;
          if (id === MAT.GATE_AND) out = highs === cnt ? 5 : 0;
          else if (id === MAT.GATE_OR) out = highs > 0 ? 5 : 0;
          else if (id === MAT.GATE_XOR) out = (highs & 1) === 1 ? 5 : 0;
          else if (id === MAT.GATE_NOT) out = highs === 0 ? 5 : 0;

          if (out > 0) {
            grid.slotNextVolt[s] = out;
            if (x < w - 1 && isWireConductor(grid.type[i + 1])) enqueue(i + 1, 1, out);
            if (y < h - 1 && isWireConductor(grid.type[i + w])) enqueue(i + w, 2, out);
          }
        } else if (id === MAT.GATE_NOT) {
          grid.slotNextVolt[s] = 5;
          if (x < w - 1 && isWireConductor(grid.type[i + 1])) enqueue(i + 1, 1, 5);
          if (y < h - 1 && isWireConductor(grid.type[i + w])) enqueue(i + w, 2, 5);
        }
      } else if (id === MAT.D_LATCH) {
        const clkHigh =
          (y > 0 && grid.getVolt(i - w) >= LOGIC_HIGH_VOLT) ||
          (y < h - 1 && grid.getVolt(i + w) >= LOGIC_HIGH_VOLT);
        if (clkHigh && x > 0 && isWireConductor(grid.type[i - 1])) {
          grid.slotLatch[s] = grid.getVolt(i - 1) >= LOGIC_HIGH_VOLT ? 5 : 0;
        }
        if (grid.slotLatch[s] >= LOGIC_HIGH_VOLT && x < w - 1 && isWireConductor(grid.type[i + 1])) {
          enqueue(i + 1, 1, 5);
        }
      } else if (id === MAT.E_INK) {
        const leftV = x > 0 && isWireConductor(grid.type[i - 1]) ? grid.getVolt(i - 1) : 0;
        const topV = y > 0 && isWireConductor(grid.type[i - w]) ? grid.getVolt(i - w) : 0;
        const maxV = leftV > topV ? leftV : topV;
        if (maxV >= 10) grid.data[i] = 0;
        else if (maxV >= LOGIC_HIGH_VOLT) grid.data[i] = 3;
        if (leftV > 0 && x < w - 1 && grid.type[i + 1] === MAT.E_INK) enqueue(i + 1, 1, leftV);
        if (topV > 0 && y < h - 1 && grid.type[i + w] === MAT.E_INK) enqueue(i + w, 2, topV);
      }
    }

    // BFS propagation
    let head = 0;
    while (head < qLen) {
      const packed = this.queuePacked[head];
      const v = this.queueVolt[head];
      head++;
      const i = packed >> 2;
      const mode = packed & 3;
      const x = i % w;
      const y = (i / w) | 0;
      const id = grid.type[i];

      if (id === MAT.JUNCTION || id === MAT.D_LATCH) {
        if (mode === 1) {
          if (x > 0) {
            const ni = i - 1;
            const nid = grid.type[ni];
            if (isWireConductor(nid) || nid === MAT.JUNCTION || nid === MAT.D_LATCH) {
              enqueue(ni, nid === MAT.JUNCTION || nid === MAT.D_LATCH ? 1 : 0, v);
            }
          }
          if (x < w - 1) {
            const ni = i + 1;
            const nid = grid.type[ni];
            if (isWireConductor(nid) || nid === MAT.JUNCTION || nid === MAT.D_LATCH) {
              enqueue(ni, nid === MAT.JUNCTION || nid === MAT.D_LATCH ? 1 : 0, v);
            }
          }
        } else if (mode === 2) {
          if (y > 0) {
            const ni = i - w;
            const nid = grid.type[ni];
            if (isWireConductor(nid) || nid === MAT.JUNCTION || nid === MAT.D_LATCH) {
              enqueue(ni, nid === MAT.JUNCTION || nid === MAT.D_LATCH ? 2 : 0, v);
            }
          }
          if (y < h - 1) {
            const ni = i + w;
            const nid = grid.type[ni];
            if (isWireConductor(nid) || nid === MAT.JUNCTION || nid === MAT.D_LATCH) {
              enqueue(ni, nid === MAT.JUNCTION || nid === MAT.D_LATCH ? 2 : 0, v);
            }
          }
        }
        continue;
      }

      if (id === MAT.SWITCH && grid.data[i] === 0) continue;
      if (id === MAT.RELAY) {
        // Control input is applied to the top or bottom side; it then joins left (input) to right (output).
        const sidePowered =
          (y > 0 && grid.getVolt(i - w) >= LOGIC_HIGH_VOLT && grid.type[i - w] !== MAT.RELAY) ||
          (y < h - 1 && grid.getVolt(i + w) >= LOGIC_HIGH_VOLT && grid.type[i + w] !== MAT.RELAY);
        if (!sidePowered) continue;
      }

      if (
        id === MAT.REGULATOR ||
        id === MAT.GATE_AND ||
        id === MAT.GATE_OR ||
        id === MAT.GATE_NOT ||
        id === MAT.GATE_XOR
      ) {
        continue;
      }

      const atten = id === MAT.WATER ? 0.88 : id === MAT.SALT_WATER ? 0.97 : 1.0;
      const nv = v * atten;

      if (x > 0) {
        const ni = i - 1;
        const nid = grid.type[ni];
        if (nid === MAT.JUNCTION || nid === MAT.D_LATCH) enqueue(ni, 1, nv);
        else if (isWireConductor(nid)) enqueue(ni, 0, nv);
      }
      if (x < w - 1) {
        const ni = i + 1;
        const nid = grid.type[ni];
        if (nid === MAT.JUNCTION || nid === MAT.D_LATCH) enqueue(ni, 1, nv);
        else if (isWireConductor(nid)) enqueue(ni, 0, nv);
      }
      if (y > 0 && id !== MAT.RELAY) {
        const ni = i - w;
        const nid = grid.type[ni];
        if (nid === MAT.JUNCTION || nid === MAT.D_LATCH) enqueue(ni, 2, nv);
        else if (nid !== MAT.RELAY && isWireConductor(nid)) enqueue(ni, 0, nv);
      }
      if (y < h - 1 && id !== MAT.RELAY) {
        const ni = i + w;
        const nid = grid.type[ni];
        if (nid === MAT.JUNCTION || nid === MAT.D_LATCH) enqueue(ni, 2, nv);
        else if (nid !== MAT.RELAY && isWireConductor(nid)) enqueue(ni, 0, nv);
      }
    }

    // Commit sparse wire voltages & wake cells whose voltage changed
    for (let s = 0; s < grid.slotCount; s++) {
      const nv = grid.slotNextVolt[s];
      if (grid.slotVolt[s] !== nv) {
        grid.slotVolt[s] = nv;
        grid.wakeIdx(grid.slotCellIdx[s]);
      }
    }

    // Step C: 8-Bit Bus Connected Component Solver (only walks sparse BUS_WIRE / ENCODER / DECODER cells)
    this.busVisitedH.fill(0);
    this.busVisitedV.fill(0);

    for (let s = 0; s < grid.slotCount; s++) {
      const startIdx = grid.slotCellIdx[s];
      if (!isBusPassable(grid.type[startIdx]) || this.busVisitedH[startIdx]) continue;

      let compLen = 0;
      let bqLen = 0;
      this.busQueue[bqLen++] = (startIdx << 2) | 0;
      this.busVisitedH[startIdx] = 1;
      let bHead = 0;

      while (bHead < bqLen) {
        const packed = this.busQueue[bHead++];
        const ci = packed >> 2;
        const mode = packed & 3;
        const cx = ci % w;
        const cy = (ci / w) | 0;
        const cid = grid.type[ci];

        if (isBusPassable(cid)) {
          this.compCells[compLen++] = ci;

          // 4 neighbors with junction mode tracking
          if (cx > 0) {
            const ni = ci - 1;
            const nid = grid.type[ni];
            if (nid === MAT.JUNCTION) {
              if (!this.busVisitedH[ni]) {
                this.busVisitedH[ni] = 1;
                this.busQueue[bqLen++] = (ni << 2) | 1;
              }
            } else if (isBusPassable(nid) && !this.busVisitedH[ni]) {
              this.busVisitedH[ni] = 1;
              this.busQueue[bqLen++] = (ni << 2) | 0;
            }
          }
          if (cx < w - 1) {
            const ni = ci + 1;
            const nid = grid.type[ni];
            if (nid === MAT.JUNCTION) {
              if (!this.busVisitedH[ni]) {
                this.busVisitedH[ni] = 1;
                this.busQueue[bqLen++] = (ni << 2) | 1;
              }
            } else if (isBusPassable(nid) && !this.busVisitedH[ni]) {
              this.busVisitedH[ni] = 1;
              this.busQueue[bqLen++] = (ni << 2) | 0;
            }
          }
          if (cy > 0) {
            const ni = ci - w;
            const nid = grid.type[ni];
            if (nid === MAT.JUNCTION) {
              if (!this.busVisitedV[ni]) {
                this.busVisitedV[ni] = 1;
                this.busQueue[bqLen++] = (ni << 2) | 2;
              }
            } else if (isBusPassable(nid) && !this.busVisitedH[ni]) {
              this.busVisitedH[ni] = 1;
              this.busQueue[bqLen++] = (ni << 2) | 0;
            }
          }
          if (cy < h - 1) {
            const ni = ci + w;
            const nid = grid.type[ni];
            if (nid === MAT.JUNCTION) {
              if (!this.busVisitedV[ni]) {
                this.busVisitedV[ni] = 1;
                this.busQueue[bqLen++] = (ni << 2) | 2;
              }
            } else if (isBusPassable(nid) && !this.busVisitedH[ni]) {
              this.busVisitedH[ni] = 1;
              this.busQueue[bqLen++] = (ni << 2) | 0;
            }
          }
        } else if (cid === MAT.JUNCTION) {
          if (mode === 1) {
            if (cx > 0) {
              const ni = ci - 1;
              const nid = grid.type[ni];
              if (nid === MAT.JUNCTION && !this.busVisitedH[ni]) {
                this.busVisitedH[ni] = 1;
                this.busQueue[bqLen++] = (ni << 2) | 1;
              } else if (isBusPassable(nid) && !this.busVisitedH[ni]) {
                this.busVisitedH[ni] = 1;
                this.busQueue[bqLen++] = (ni << 2) | 0;
              }
            }
            if (cx < w - 1) {
              const ni = ci + 1;
              const nid = grid.type[ni];
              if (nid === MAT.JUNCTION && !this.busVisitedH[ni]) {
                this.busVisitedH[ni] = 1;
                this.busQueue[bqLen++] = (ni << 2) | 1;
              } else if (isBusPassable(nid) && !this.busVisitedH[ni]) {
                this.busVisitedH[ni] = 1;
                this.busQueue[bqLen++] = (ni << 2) | 0;
              }
            }
          } else if (mode === 2) {
            if (cy > 0) {
              const ni = ci - w;
              const nid = grid.type[ni];
              if (nid === MAT.JUNCTION && !this.busVisitedV[ni]) {
                this.busVisitedV[ni] = 1;
                this.busQueue[bqLen++] = (ni << 2) | 2;
              } else if (isBusPassable(nid) && !this.busVisitedH[ni]) {
                this.busVisitedH[ni] = 1;
                this.busQueue[bqLen++] = (ni << 2) | 0;
              }
            }
            if (cy < h - 1) {
              const ni = ci + w;
              const nid = grid.type[ni];
              if (nid === MAT.JUNCTION && !this.busVisitedV[ni]) {
                this.busVisitedV[ni] = 1;
                this.busQueue[bqLen++] = (ni << 2) | 2;
              } else if (isBusPassable(nid) && !this.busVisitedH[ni]) {
                this.busVisitedH[ni] = 1;
                this.busQueue[bqLen++] = (ni << 2) | 0;
              }
            }
          }
        }
      }

      // Deterministic in-place sort of subarray compCells[0..compLen)
      this.compCells.subarray(0, compLen).sort();

      let busVal = 0;
      let encPin = 0;

      for (let k = 0; k < compLen; k++) {
        const ci = this.compCells[k];
        const cx = ci % w;
        const cy = (ci / w) | 0;
        const cid = grid.type[ci];

        if (cid === MAT.BUS_ENCODER) {
          let foundPin = false;
          // Top, Right, Bottom, Left order
          if (cy > 0) {
            const wi = ci - w;
            const wid = grid.type[wi];
            if (isWireConductor(wid) && !isBusNode(wid)) {
              if (grid.getVolt(wi) >= LOGIC_HIGH_VOLT) busVal |= 1 << (encPin & 7);
              encPin++;
              foundPin = true;
            }
          }
          if (cx < w - 1) {
            const wi = ci + 1;
            const wid = grid.type[wi];
            if (isWireConductor(wid) && !isBusNode(wid)) {
              if (grid.getVolt(wi) >= LOGIC_HIGH_VOLT) busVal |= 1 << (encPin & 7);
              encPin++;
              foundPin = true;
            }
          }
          if (cy < h - 1) {
            const wi = ci + w;
            const wid = grid.type[wi];
            if (isWireConductor(wid) && !isBusNode(wid)) {
              if (grid.getVolt(wi) >= LOGIC_HIGH_VOLT) busVal |= 1 << (encPin & 7);
              encPin++;
              foundPin = true;
            }
          }
          if (cx > 0) {
            const wi = ci - 1;
            const wid = grid.type[wi];
            if (isWireConductor(wid) && !isBusNode(wid)) {
              if (grid.getVolt(wi) >= LOGIC_HIGH_VOLT) busVal |= 1 << (encPin & 7);
              encPin++;
              foundPin = true;
            }
          }
          if (!foundPin) encPin++;
        }

        // Check adjacent bus drivers: left, right, top, bottom
        for (let dir = 0; dir < 4; dir++) {
          let di = -1;
          if (dir === 0 && cx > 0) di = ci - 1;
          else if (dir === 1 && cx < w - 1) di = ci + 1;
          else if (dir === 2 && cy > 0) di = ci - w;
          else if (dir === 3 && cy < h - 1) di = ci + w;
          if (di === -1) continue;

          const did = grid.type[di];
          const dx = di % w;
          const dy = (di / w) | 0;

          if (did === MAT.ADC) {
            let maxV = 0;
            if (dx > 0 && isWireConductor(grid.type[di - 1])) maxV = Math.max(maxV, grid.getVolt(di - 1));
            if (dx < w - 1 && isWireConductor(grid.type[di + 1])) maxV = Math.max(maxV, grid.getVolt(di + 1));
            if (dy > 0 && isWireConductor(grid.type[di - w])) maxV = Math.max(maxV, grid.getVolt(di - w));
            if (dy < h - 1 && isWireConductor(grid.type[di + w])) maxV = Math.max(maxV, grid.getVolt(di + w));
            busVal |= Math.min(255, Math.round((maxV / 24) * 255));
          } else if (did === MAT.TEMP_SENSOR) {
            const t = Math.max(-64, Math.min(191, Math.round(heatQToCelsius(grid.heat[di]))));
            const encoded = t < 0 ? 256 + t : t;
            busVal |= encoded & 255;
          } else if (did === MAT.SAMPLE_SCANNER) {
            let scanned = 0;
            if (dx > 0 && grid.type[di - 1] !== MAT.EMPTY && !isElectronic(grid.type[di - 1])) scanned = grid.type[di - 1];
            else if (dx < w - 1 && grid.type[di + 1] !== MAT.EMPTY && !isElectronic(grid.type[di + 1])) scanned = grid.type[di + 1];
            else if (dy > 0 && grid.type[di - w] !== MAT.EMPTY && !isElectronic(grid.type[di - w])) scanned = grid.type[di - w];
            else if (dy < h - 1 && grid.type[di + w] !== MAT.EMPTY && !isElectronic(grid.type[di + w])) scanned = grid.type[di + w];
            if (scanned > 0) busVal |= scanned & 255;
          } else if (did === MAT.SHIFT_LEFT || did === MAT.SHIFT_RIGHT) {
            if (di === ci - 1 || di === ci - w) {
              const left = behind(grid, di, 1, dx);
              const top = behind(grid, di, w, dy);
              const inLeft = left >= 0 ? grid.getBus(left) : 0;
              const inTop = top >= 0 ? grid.getBus(top) : 0;
              const inVal = inLeft || inTop;
              busVal |= did === MAT.SHIFT_LEFT ? (inVal << 1) & 255 : (inVal >> 1) & 255;
            }
          } else if (did === MAT.D_LATCH) {
            if (di === ci - 1) {
              const clkHigh =
                (dy > 0 && grid.getVolt(di - w) >= LOGIC_HIGH_VOLT) ||
                (dy < h - 1 && grid.getVolt(di + w) >= LOGIC_HIGH_VOLT);
              const from = behind(grid, di, 1, dx);
              if (clkHigh && from >= 0) grid.setLatch(di, grid.getBus(from));
              busVal |= grid.getLatch(di);
            }
          } else if (
            did === MAT.GATE_AND ||
            did === MAT.GATE_OR ||
            did === MAT.GATE_NOT ||
            did === MAT.GATE_XOR
          ) {
            if (di === ci - 1 || di === ci - w) {
              let gCnt = 0;
              const left = behind(grid, di, 1, dx);
              const top = behind(grid, di, w, dy);
              if (left >= 0) this.gateInputs[gCnt++] = grid.getBus(left);
              if (top >= 0) this.gateInputs[gCnt++] = grid.getBus(top);
              if (gCnt > 0) {
                if (did === MAT.GATE_OR) {
                  let r = 0;
                  for (let m = 0; m < gCnt; m++) r |= this.gateInputs[m];
                  busVal |= r;
                } else if (did === MAT.GATE_AND) {
                  let r = 255;
                  for (let m = 0; m < gCnt; m++) r &= this.gateInputs[m];
                  busVal |= r;
                } else if (did === MAT.GATE_XOR) {
                  let r = 0;
                  for (let m = 0; m < gCnt; m++) r ^= this.gateInputs[m];
                  busVal |= r;
                } else if (did === MAT.GATE_NOT) {
                  busVal |= (~this.gateInputs[0]) & 255;
                }
              }
            }
          }
        }
      }

      const finalVal = busVal & 255;
      let decPin = 0;
      for (let k = 0; k < compLen; k++) {
        const ci = this.compCells[k];
        const prevB = grid.getBus(ci);
        if (prevB !== finalVal) {
          grid.setBus(ci, finalVal);
          grid.wakeIdx(ci);
        }
        if (grid.type[ci] === MAT.BUS_DECODER) {
          const cx = ci % w;
          const cy = (ci / w) | 0;
          let foundPin = false;
          if (cy > 0) {
            const wi = ci - w;
            const wid = grid.type[wi];
            if (isWireConductor(wid) && !isBusNode(wid)) {
              if (((finalVal >> (decPin & 7)) & 1) === 1) {
                grid.setVolt(wi, Math.max(grid.getVolt(wi), 5 / MANUAL_PULSE_DECAY));
                grid.flags[wi] |= CELL_FLAG_PULSE;
              }
              decPin++;
              foundPin = true;
            }
          }
          if (cx < w - 1) {
            const wi = ci + 1;
            const wid = grid.type[wi];
            if (isWireConductor(wid) && !isBusNode(wid)) {
              if (((finalVal >> (decPin & 7)) & 1) === 1) {
                grid.setVolt(wi, Math.max(grid.getVolt(wi), 5 / MANUAL_PULSE_DECAY));
                grid.flags[wi] |= CELL_FLAG_PULSE;
              }
              decPin++;
              foundPin = true;
            }
          }
          if (cy < h - 1) {
            const wi = ci + w;
            const wid = grid.type[wi];
            if (isWireConductor(wid) && !isBusNode(wid)) {
              if (((finalVal >> (decPin & 7)) & 1) === 1) {
                grid.setVolt(wi, Math.max(grid.getVolt(wi), 5 / MANUAL_PULSE_DECAY));
                grid.flags[wi] |= CELL_FLAG_PULSE;
              }
              decPin++;
              foundPin = true;
            }
          }
          if (cx > 0) {
            const wi = ci - 1;
            const wid = grid.type[wi];
            if (isWireConductor(wid) && !isBusNode(wid)) {
              if (((finalVal >> (decPin & 7)) & 1) === 1) {
                grid.setVolt(wi, Math.max(grid.getVolt(wi), 5 / MANUAL_PULSE_DECAY));
                grid.flags[wi] |= CELL_FLAG_PULSE;
              }
              decPin++;
              foundPin = true;
            }
          }
          if (!foundPin) decPin++;
        }
      }
    }

    // Step D: Actuate powered/bus-driven devices (iterate ONLY over sparse electronic slots)
    const devSlotCount = grid.slotCount;
    for (let s = 0; s < devSlotCount; s++) {
      const i = grid.slotCellIdx[s];
      const id = grid.type[i];
      const x = i % w;
      const y = (i / w) | 0;

      if (id === MAT.RGB_LED) {
        let bVal = 0;
        if (x > 0 && isBusPassable(grid.type[i - 1])) bVal |= grid.getBus(i - 1);
        if (x < w - 1 && isBusPassable(grid.type[i + 1])) bVal |= grid.getBus(i + 1);
        if (y > 0 && isBusPassable(grid.type[i - w])) bVal |= grid.getBus(i - w);
        if (y < h - 1 && isBusPassable(grid.type[i + w])) bVal |= grid.getBus(i + w);
        grid.slotBus[s] = bVal & 7;
      } else if (id === MAT.E_INK) {
        let bVal = 0;
        let hasBus = false;
        if (x > 0 && (isBusPassable(grid.type[i - 1]) || grid.type[i - 1] === MAT.E_INK)) {
          bVal = grid.getBus(i - 1);
          hasBus = true;
        } else if (y > 0 && (isBusPassable(grid.type[i - w]) || grid.type[i - w] === MAT.E_INK)) {
          bVal = grid.getBus(i - w);
          hasBus = true;
        }
        if (!hasBus) {
          // Plain-wire mode: 5 V paints black, 12 V (or more) clears.
          let wv = 0;
          if (x > 0 && isWireConductor(grid.type[i - 1]) && !isBusNode(grid.type[i - 1])) wv = Math.max(wv, grid.getVolt(i - 1));
          if (y > 0 && isWireConductor(grid.type[i - w]) && !isBusNode(grid.type[i - w])) wv = Math.max(wv, grid.getVolt(i - w));
          if (wv >= 10) grid.data[i] = 0;
          else if (wv >= LOGIC_HIGH_VOLT) grid.data[i] = 3;
        }
        if (hasBus) {
          const prev = grid.slotBus[s];
          grid.slotBus[s] = bVal;
          if (bVal >= 1 && bVal <= 3) grid.data[i] = bVal;
          else if (bVal === 4) grid.data[i] = 0;
          else if (bVal === 8 && prev !== 8) {
            grid.data[i] = grid.data[i] === 0 ? 3 : 0;
          }
        }
      } else if (id === MAT.REPLICATOR) {
        let code = 0;
        if (x > 0 && isBusPassable(grid.type[i - 1])) code = grid.getBus(i - 1);
        else if (x < w - 1 && isBusPassable(grid.type[i + 1])) code = grid.getBus(i + 1);
        else if (y > 0 && isBusPassable(grid.type[i - w])) code = grid.getBus(i - w);
        else if (y < h - 1 && isBusPassable(grid.type[i + w])) code = grid.getBus(i + w);

        if (code > 0 && (MAT_FLAGS[code] & MFLAG_DEFINED) !== 0 && tickCount % 8 === 0) {
          const cst = MAT_STATE[code];
          if (cst !== STATE_TOOL && cst !== STATE_ENTITY && code !== MAT.CONCRETE_SOLID && code !== MAT.LIQUID_GALLIUM && code !== MAT.MOLTEN_GLASS && code !== MAT.MOLTEN_METAL && code !== MAT.MOLTEN_COPPER && code !== MAT.RUST && code !== MAT.SMOKE && code !== MAT.WET_SOIL && code !== MAT.LILYPAD && code !== MAT.LOTUS_FLOWER && code !== MAT.TADPOLE && code !== MAT.GOO && code !== MAT.SILK_WEB && code !== MAT.LIQUID_WAX) {
            // Output to the first free side: below, above, then right/left
            for (let k = 0; k < 4; k++) {
              const sx = x + (k === 2 ? 1 : k === 3 ? -1 : 0);
              const sy = y + (k === 0 ? 1 : k === 1 ? -1 : 0);
              if (!grid.inBounds(sx, sy) || grid.type[sy * w + sx] !== MAT.EMPTY) continue;
              if (cst === STATE_SOLID) {
                grid.setCell(sx, sy, MAT.GOO, rng, grid.ambientTemp, code);
              } else {
                grid.setCell(sx, sy, code, rng);
              }
              break;
            }
          }
        }
      } else if (id === MAT.HEATING_WIRE) {
        const v = grid.slotVolt[s];
        if (v >= 2) {
          const nextC = Math.min(1800, grid.getTempC(i) + v * 5.5);
          grid.addHeatC(i, nextC - grid.getTempC(i));
          grid.wakeCell(x, y);
        }
      } else if (id === MAT.LASER) {
        const v = grid.slotVolt[s];
        if (v >= LOGIC_HIGH_VOLT) {
          grid.wakeCell(x, y);
          const period = Math.max(2, Math.round(24 / Math.max(3, v)));
          if (tickCount % period === 0) {
            soundEvents.laser++;
            this.fireLaser(grid, rng, x, y, hooks);
          }
        }
      } else if (id === MAT.TESLA_COIL) {
        const v = grid.slotVolt[s];
        if (v >= 4) {
          grid.wakeCell(x, y);
          if (rng.chance(Math.min(0.45, v / 50))) {
            const reach = Math.min(45, Math.round(6 + v * 1.4));
            const sx = x + (rng.nextInt(5) - 2);
            const sy = y + (rng.nextInt(3) - 1);
            soundEvents.tesla++;
            this.spawnLightningBolt(grid, rng, sx, sy, reach, v, hooks);
          }
        }
      } else if (id === MAT.SLIDING_DOOR) {
        const shouldOpen = grid.slotVolt[s] >= LOGIC_HIGH_VOLT;
        const wasOpen = grid.data[i] === 1;
        if (shouldOpen !== wasOpen) {
          grid.data[i] = shouldOpen ? 1 : 0;
          soundEvents.door++;
          grid.wakeCell(x, y);
          for (let oy = -2; oy <= 2; oy++) {
            for (let ox = -2; ox <= 2; ox++) {
              const nx = x + ox;
              const ny = y + oy;
              if (grid.inBounds(nx, ny)) {
                const ni = ny * w + nx;
                const st = MAT_STATE[grid.type[ni]];
                if ((st === STATE_POWDER || st === STATE_LIQUID) && grid.inBounds(nx, y - 3)) {
                  const dest = (y - 3) * w + nx;
                  if (grid.type[dest] === MAT.EMPTY) {
                    grid.swapCells(ni, dest);
                  }
                }
              }
            }
          }
          for (let k = 0; k < hooks.entities.length; k++) {
            const ent = hooks.entities[k];
            const dx = ent.x - x;
            const dy = ent.y - y;
            if (dx * dx + dy * dy < 64) {
              ent.vy -= 2.2;
              ent.vx += (ent.x >= x ? 1 : -1) * 1.6;
            }
          }
        }
      }
    }

    // Step E: Reclaim transient sparse slots that are no longer needed
    for (let s = grid.slotCount - 1; s >= 0; s--) {
      const ci = grid.slotCellIdx[s];
      const id = grid.type[ci];
      if (
        !grid.needsPersistentSparseSlot(id) &&
        grid.slotVolt[s] <= 0 &&
        grid.slotBus[s] === 0 &&
        grid.slotLatch[s] === 0 &&
        grid.slotTapMat[s] === 0 &&
        (grid.flags[ci] & CELL_FLAG_PULSE) === 0
      ) {
        grid.releaseSparseSlot(ci);
      }
    }
  }

  private fireLaser(
    grid: Grid,
    rng: XorShift32,
    lx: number,
    ly: number,
    hooks?: ElectronicHooks
  ): void {
    const w = grid.width;
    const h = grid.height;
    // The emitter's data byte holds its direction (0..7, clockwise from right)
    const dir = grid.data[ly * w + lx] & 7;
    const dx = LASER_DX[dir];
    const dy = LASER_DY[dir];
    let x = lx + dx;
    let y = ly + dy;
    let hitTarget = false;
    let liquidDepth = 0;
    while (x >= 0 && x < w && y >= 0 && y < h) {
      const i = y * w + x;
      const id = grid.type[i];
      if (
        id === MAT.EMPTY ||
        id === MAT.SMOKE ||
        id === MAT.STEAM ||
        id === MAT.NEON ||
        id === MAT.NITROGEN_GAS ||
        id === MAT.LASER
      ) {
        x += dx;
        y += dy;
        continue;
      }
      if (id === MAT.SLIDING_DOOR && grid.data[i] === 1) {
        x += dx;
        y += dy;
        continue;
      }
      // Water and ice let the beam through but absorb part of it as heat
      if (id === MAT.WATER || id === MAT.SALT_WATER || id === MAT.ACID || id === MAT.ICE || id === MAT.SNOW) {
        // the beam weakens the deeper it goes
        const heat = Math.max(8, 55 - liquidDepth * 2);
        liquidDepth++;
        grid.addHeatC(i, heat);
        grid.wakeCell(x, y);
        if (hooks?.spawnSpark && rng.chance(0.03)) hooks.spawnSpark(x + 0.5, y + 0.5, 0, -0.5, 12, 0.75, 0.9, 1.0);
        x += dx;
        y += dy;
        continue;
      }
      if ((MAT_FLAGS[id] & 16) !== 0) {
        // MFLAG_TRANSPARENT
        x += dx;
        y += dy;
        continue;
      }
      hitTarget = true;
      if (id === MAT.INDESTRUCTIBLE) {
        break;
      }
      grid.addHeatC(i, 650);
      grid.wakeCell(x, y);
      if ((MAT_FLAGS[id] & 8) === 0 || rng.chance(0.35)) {
        // !MFLAG_STRONG
        grid.setCell(x, y, rng.chance(0.3) ? MAT.FIRE : MAT.EMPTY, rng, 900);
      }
      break;
    }
    const sx = lx + 0.5 + dx * 0.5;
    const sy = ly + 0.5 + dy * 0.5;
    const ex = x + 0.5 - dx * 0.5;
    const ey = y + 0.5 - dy * 0.5;
    this.pushLaserRay(sx, sy, ex, ey);
    hooks?.spawnTracer?.(sx, sy, ex, ey, 5, 1.0, 0.25, 0.45);
    if (hitTarget && hooks?.spawnSpark && rng.chance(0.45)) {
      const ang = Math.atan2(-dy, -dx) + (rng.nextFloat() - 0.5) * 2.2;
      const spd = 0.7 + rng.nextFloat() * 1.4;
      hooks.spawnSpark(ex, ey, Math.cos(ang) * spd, Math.sin(ang) * spd, 8 + rng.nextInt(8), 1.0, 0.45, 0.55);
    }
  }
}
