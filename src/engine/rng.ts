import { DEFAULT_SEED } from './tuning';

/**
 * Deterministic 32-bit XorShift PRNG.
 * Zero Math.random() calls exist inside src/engine/.
 */
export class XorShift32 {
  private state: number;

  constructor(seed: number = DEFAULT_SEED) {
    this.state = (seed | 0) || DEFAULT_SEED;
  }

  public getSeed(): number {
    return this.state >>> 0;
  }

  public setSeed(seed: number): void {
    this.state = (seed | 0) || DEFAULT_SEED;
  }

  /** Returns next unsigned 32-bit integer in [1, 0xffffffff]. */
  public nextU32(): number {
    let x = this.state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x;
    return x >>> 0;
  }

  /** Returns float in [0, 1). */
  public nextFloat(): number {
    return this.nextU32() / 4294967296;
  }

  /** Returns integer in [0, maxExclusive - 1]. Assumes maxExclusive > 0. */
  public nextInt(maxExclusive: number): number {
    return (this.nextU32() % maxExclusive) | 0;
  }

  /** Returns true with probability p in [0, 1]. */
  public chance(p: number): boolean {
    if (p <= 0) return false;
    if (p >= 1) return true;
    return this.nextU32() < p * 4294967296;
  }

  /** Returns integer in [min, maxInclusive]. */
  public rangeInt(min: number, maxInclusive: number): number {
    return min + this.nextInt(maxInclusive - min + 1);
  }
}
