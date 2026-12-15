import { XorShift32 } from './rng';
import {
  FX_EMBER_BUOYANCY,
  FX_EMBER_DRAG,
  FX_MAX_EMBERS,
  FX_MAX_FLASHES,
  FX_MAX_SPARKS,
  FX_MAX_TRACERS,
  FX_SPARK_DRAG,
  FX_SPARK_GRAVITY,
} from './tuning';

/**
 * Fixed-pool additive visual effects overlay state (sparks, embers, explosion flashes, tracers).
 * All storage is preallocated in flat Float32Arrays for zero per-tick GC allocations.
 */
export class EffectsSystem {
  // Sparks pool
  public sparkCount = 0;
  public readonly sparkX = new Float32Array(FX_MAX_SPARKS);
  public readonly sparkY = new Float32Array(FX_MAX_SPARKS);
  public readonly sparkVx = new Float32Array(FX_MAX_SPARKS);
  public readonly sparkVy = new Float32Array(FX_MAX_SPARKS);
  public readonly sparkLife = new Float32Array(FX_MAX_SPARKS);
  public readonly sparkMaxLife = new Float32Array(FX_MAX_SPARKS);
  public readonly sparkR = new Float32Array(FX_MAX_SPARKS);
  public readonly sparkG = new Float32Array(FX_MAX_SPARKS);
  public readonly sparkB = new Float32Array(FX_MAX_SPARKS);
  private sparkWriteCursor = 0;

  // Embers pool
  public emberCount = 0;
  public readonly emberX = new Float32Array(FX_MAX_EMBERS);
  public readonly emberY = new Float32Array(FX_MAX_EMBERS);
  public readonly emberVx = new Float32Array(FX_MAX_EMBERS);
  public readonly emberVy = new Float32Array(FX_MAX_EMBERS);
  public readonly emberLife = new Float32Array(FX_MAX_EMBERS);
  public readonly emberMaxLife = new Float32Array(FX_MAX_EMBERS);
  public readonly emberR = new Float32Array(FX_MAX_EMBERS);
  public readonly emberG = new Float32Array(FX_MAX_EMBERS);
  public readonly emberB = new Float32Array(FX_MAX_EMBERS);
  private emberWriteCursor = 0;

  // Explosion flashes pool
  public flashCount = 0;
  public readonly flashX = new Float32Array(FX_MAX_FLASHES);
  public readonly flashY = new Float32Array(FX_MAX_FLASHES);
  public readonly flashMaxRadius = new Float32Array(FX_MAX_FLASHES);
  public readonly flashLife = new Float32Array(FX_MAX_FLASHES);
  public readonly flashMaxLife = new Float32Array(FX_MAX_FLASHES);
  public readonly flashR = new Float32Array(FX_MAX_FLASHES);
  public readonly flashG = new Float32Array(FX_MAX_FLASHES);
  public readonly flashB = new Float32Array(FX_MAX_FLASHES);
  private flashWriteCursor = 0;

  // Tracers pool
  public tracerCount = 0;
  public readonly tracerX1 = new Float32Array(FX_MAX_TRACERS);
  public readonly tracerY1 = new Float32Array(FX_MAX_TRACERS);
  public readonly tracerX2 = new Float32Array(FX_MAX_TRACERS);
  public readonly tracerY2 = new Float32Array(FX_MAX_TRACERS);
  public readonly tracerLife = new Float32Array(FX_MAX_TRACERS);
  public readonly tracerMaxLife = new Float32Array(FX_MAX_TRACERS);
  public readonly tracerR = new Float32Array(FX_MAX_TRACERS);
  public readonly tracerG = new Float32Array(FX_MAX_TRACERS);
  public readonly tracerB = new Float32Array(FX_MAX_TRACERS);
  public readonly tracerW = new Float32Array(FX_MAX_TRACERS).fill(0.7);
  private tracerWriteCursor = 0;

  public clear(): void {
    this.sparkCount = 0;
    this.emberCount = 0;
    this.flashCount = 0;
    this.tracerCount = 0;
    this.sparkWriteCursor = 0;
    this.emberWriteCursor = 0;
    this.flashWriteCursor = 0;
    this.tracerWriteCursor = 0;
  }

  public spawnSpark(
    x: number,
    y: number,
    vx: number,
    vy: number,
    life = 18,
    r = 1.0,
    g = 0.78,
    b = 0.28
  ): void {
    let idx: number;
    if (this.sparkCount < FX_MAX_SPARKS) {
      idx = this.sparkCount++;
    } else {
      idx = this.sparkWriteCursor;
      this.sparkWriteCursor = (this.sparkWriteCursor + 1) % FX_MAX_SPARKS;
    }
    this.sparkX[idx] = x;
    this.sparkY[idx] = y;
    this.sparkVx[idx] = vx;
    this.sparkVy[idx] = vy;
    this.sparkLife[idx] = life;
    this.sparkMaxLife[idx] = life;
    this.sparkR[idx] = r;
    this.sparkG[idx] = g;
    this.sparkB[idx] = b;
  }

  public spawnEmber(
    x: number,
    y: number,
    vx: number,
    vy: number,
    life = 34,
    r = 1.0,
    g = 0.45,
    b = 0.1
  ): void {
    let idx: number;
    if (this.emberCount < FX_MAX_EMBERS) {
      idx = this.emberCount++;
    } else {
      idx = this.emberWriteCursor;
      this.emberWriteCursor = (this.emberWriteCursor + 1) % FX_MAX_EMBERS;
    }
    this.emberX[idx] = x;
    this.emberY[idx] = y;
    this.emberVx[idx] = vx;
    this.emberVy[idx] = vy;
    this.emberLife[idx] = life;
    this.emberMaxLife[idx] = life;
    this.emberR[idx] = r;
    this.emberG[idx] = g;
    this.emberB[idx] = b;
  }

  public spawnFlash(
    x: number,
    y: number,
    maxRadius: number,
    life = 14,
    r = 1.0,
    g = 0.72,
    b = 0.34
  ): void {
    let idx: number;
    if (this.flashCount < FX_MAX_FLASHES) {
      idx = this.flashCount++;
    } else {
      idx = this.flashWriteCursor;
      this.flashWriteCursor = (this.flashWriteCursor + 1) % FX_MAX_FLASHES;
    }
    this.flashX[idx] = x;
    this.flashY[idx] = y;
    this.flashMaxRadius[idx] = maxRadius;
    this.flashLife[idx] = life;
    this.flashMaxLife[idx] = life;
    this.flashR[idx] = r;
    this.flashG[idx] = g;
    this.flashB[idx] = b;
  }

  public spawnTracer(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    life = 8,
    r = 1.0,
    g = 0.32,
    b = 0.45,
    width = 0.7
  ): void {
    let idx: number;
    if (this.tracerCount < FX_MAX_TRACERS) {
      idx = this.tracerCount++;
    } else {
      idx = this.tracerWriteCursor;
      this.tracerWriteCursor = (this.tracerWriteCursor + 1) % FX_MAX_TRACERS;
    }
    this.tracerX1[idx] = x1;
    this.tracerY1[idx] = y1;
    this.tracerX2[idx] = x2;
    this.tracerY2[idx] = y2;
    this.tracerLife[idx] = life;
    this.tracerMaxLife[idx] = life;
    this.tracerR[idx] = r;
    this.tracerG[idx] = g;
    this.tracerB[idx] = b;
    this.tracerW[idx] = width;
  }

  public step(rng: XorShift32): void {
    // Sparks
    for (let i = this.sparkCount - 1; i >= 0; i--) {
      const rem = this.sparkLife[i] - 1;
      if (rem <= 0) {
        const last = --this.sparkCount;
        if (i !== last) {
          this.sparkX[i] = this.sparkX[last];
          this.sparkY[i] = this.sparkY[last];
          this.sparkVx[i] = this.sparkVx[last];
          this.sparkVy[i] = this.sparkVy[last];
          this.sparkLife[i] = this.sparkLife[last];
          this.sparkMaxLife[i] = this.sparkMaxLife[last];
          this.sparkR[i] = this.sparkR[last];
          this.sparkG[i] = this.sparkG[last];
          this.sparkB[i] = this.sparkB[last];
        }
      } else {
        this.sparkLife[i] = rem;
        this.sparkVx[i] *= FX_SPARK_DRAG;
        this.sparkVy[i] = this.sparkVy[i] * FX_SPARK_DRAG + FX_SPARK_GRAVITY;
        this.sparkX[i] += this.sparkVx[i];
        this.sparkY[i] += this.sparkVy[i];
      }
    }

    // Embers
    for (let i = this.emberCount - 1; i >= 0; i--) {
      const rem = this.emberLife[i] - 1;
      if (rem <= 0) {
        const last = --this.emberCount;
        if (i !== last) {
          this.emberX[i] = this.emberX[last];
          this.emberY[i] = this.emberY[last];
          this.emberVx[i] = this.emberVx[last];
          this.emberVy[i] = this.emberVy[last];
          this.emberLife[i] = this.emberLife[last];
          this.emberMaxLife[i] = this.emberMaxLife[last];
          this.emberR[i] = this.emberR[last];
          this.emberG[i] = this.emberG[last];
          this.emberB[i] = this.emberB[last];
        }
      } else {
        this.emberLife[i] = rem;
        const jitterX = (rng.nextFloat() - 0.5) * 0.08;
        this.emberVx[i] = (this.emberVx[i] + jitterX) * FX_EMBER_DRAG;
        this.emberVy[i] = (this.emberVy[i] + FX_EMBER_BUOYANCY) * FX_EMBER_DRAG;
        this.emberX[i] += this.emberVx[i];
        this.emberY[i] += this.emberVy[i];
      }
    }

    // Flashes
    for (let i = this.flashCount - 1; i >= 0; i--) {
      const rem = this.flashLife[i] - 1;
      if (rem <= 0) {
        const last = --this.flashCount;
        if (i !== last) {
          this.flashX[i] = this.flashX[last];
          this.flashY[i] = this.flashY[last];
          this.flashMaxRadius[i] = this.flashMaxRadius[last];
          this.flashLife[i] = this.flashLife[last];
          this.flashMaxLife[i] = this.flashMaxLife[last];
          this.flashR[i] = this.flashR[last];
          this.flashG[i] = this.flashG[last];
          this.flashB[i] = this.flashB[last];
        }
      } else {
        this.flashLife[i] = rem;
      }
    }

    // Tracers
    for (let i = this.tracerCount - 1; i >= 0; i--) {
      const rem = this.tracerLife[i] - 1;
      if (rem <= 0) {
        const last = --this.tracerCount;
        if (i !== last) {
          this.tracerX1[i] = this.tracerX1[last];
          this.tracerY1[i] = this.tracerY1[last];
          this.tracerX2[i] = this.tracerX2[last];
          this.tracerY2[i] = this.tracerY2[last];
          this.tracerLife[i] = this.tracerLife[last];
          this.tracerMaxLife[i] = this.tracerMaxLife[last];
          this.tracerR[i] = this.tracerR[last];
          this.tracerG[i] = this.tracerG[last];
          this.tracerB[i] = this.tracerB[last];
          this.tracerW[i] = this.tracerW[last];
        }
      } else {
        this.tracerLife[i] = rem;
      }
    }
  }
}
