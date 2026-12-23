import { MAT } from '../types/sandbox';
import type { Grid } from './grid';
import { HEAT_Q_TO_C, MAT_STATE, STATE_GAS, STATE_LIQUID, STATE_POWDER, STATE_EMPTY } from './materialsTable';

/** Cavities bigger than this behave like open air. */
const MAX_VOLUME = 4000;
/** A pocket needs this many gas cells before it can push a wall out. */
const MIN_GAS = 20;
const MAX_BREAKS = 3;
const MAX_WALL = 6;

/** Pressure (atm-like: fill fraction x absolute temperature / 293 K) a wall cell can hold. */
function strength(id: number): number {
  switch (id) {
    case MAT.INDESTRUCTIBLE:
    case MAT.DIAMOND:
      return Infinity;
    case MAT.GLASS:
    case MAT.ICE:
      return 0.9;
    case MAT.WOOD:
    case MAT.WAX:
    case MAT.PARAFFIN:
      return 1.15;
    case MAT.STONE:
    case MAT.CONCRETE_SOLID:
      return 2.0;
    case MAT.METAL:
    case MAT.COPPER:
    case MAT.WALL:
      return 3.5;
    default:
      return 2.5;
  }
}

let seen = new Int32Array(0);
let queue = new Int32Array(0);
let stamp = 0;

/**
 * Finds gas trapped in sealed cavities and returns the wall cells its pressure breaks.
 * A cavity is everything reachable without crossing a solid; only empty and gas cells count as volume.
 */
export function findPressureBreaks(grid: Grid, charge: Map<number, number>): number[] {
  const w = grid.width;
  const h = grid.height;
  const n = w * h;
  if (seen.length < n) {
    seen = new Int32Array(n);
    queue = new Int32Array(n);
  }
  const type = grid.type;
  if (!grid.confined || grid.confined.length !== n) grid.confined = new Uint8Array(n);
  const confined = grid.confined;
  confined.fill(0);
  const open = (id: number) => {
    const s = MAT_STATE[id];
    return s === STATE_EMPTY || s === STATE_GAS || s === STATE_LIQUID || s === STATE_POWDER;
  };
  const breaks: number[] = [];
  const first = stamp + 1;
  for (let start = 0; start < n; start++) {
    if (MAT_STATE[type[start]] !== STATE_GAS || seen[start] >= first) continue;
    const mark = ++stamp;
    seen[start] = mark;
    queue[0] = start;
    let tail = 1;
    let volume = 0;
    let gas = 0;
    let push = 0;
    let empty = 0;
    const taps: number[] = [];
    for (let head = 0; head < tail; head++) {
      const i = queue[head];
      const s = MAT_STATE[type[i]];
      if (s === STATE_GAS) {
        gas++;
        volume++;
        // one water cell boils into one steam cell here, but real steam expands far more, so it pushes harder
        push += ((HEAT_Q_TO_C[grid.heat[i]] + 273) / 293) * (type[i] === MAT.STEAM ? 1.8 : 1);
      } else if (s === STATE_EMPTY) {
        volume++;
        empty++;
      }
      const x = i % w;
      for (let d = 0; d < 4; d++) {
        const k = d === 0 ? (x > 0 ? i - 1 : -1) : d === 1 ? (x < w - 1 ? i + 1 : -1) : d === 2 ? i - w : i + w;
        if (k < 0 || k >= n || seen[k] === mark) continue;
        if (!open(type[k])) {
          if (s === STATE_GAS && type[k] === MAT.TAP && MAT_STATE[grid.getTapMat(k)] === STATE_GAS && !taps.includes(k)) taps.push(k);
          continue;
        }
        seen[k] = mark;
        queue[tail++] = k;
      }
    }
    if (volume > MAX_VOLUME) continue;
    // gas that has room to spread inside a sealed space is kept awake so it can fill it
    const room = volume > gas;
    for (let head = 0; head < tail; head++) {
      const i = queue[head];
      confined[i] = 1;
      if (room && MAT_STATE[type[i]] === STATE_GAS) grid.wakeCell(i % w, (i / w) | 0);
    }
    if (gas < MIN_GAS) continue;
    // a gas tap that keeps feeding an already full space keeps raising the pressure
    let fed = 0;
    for (const t of taps) {
      if (empty <= volume * 0.03) {
        const c = (charge.get(t) ?? 0) + 0.03;
        charge.set(t, c);
        fed += c;
      } else charge.delete(t);
    }
    const pressure = push / volume + fed;
    if (pressure < 0.9) continue;

    // wall cells next to the gas that have somewhere outside to burst into
    const weak: number[] = [];
    let weakest = Infinity;
    for (let head = 0; head < tail; head++) {
      const i = queue[head];
      if (MAT_STATE[type[i]] !== STATE_GAS) continue;
      const x = i % w;
      const y = (i / w) | 0;
      for (let d = 0; d < 4; d++) {
        const dx = d === 0 ? -1 : d === 1 ? 1 : 0;
        const dy = d === 2 ? -1 : d === 3 ? 1 : 0;
        let cx = x + dx;
        let cy = y + dy;
        if (cx < 0 || cy < 0 || cx >= w || cy >= h) continue;
        const wall = cy * w + cx;
        if (open(type[wall])) continue;
        const need = strength(type[wall]);
        if (need > pressure || need > weakest) continue;
        let outside = false;
        for (let t = 1; t <= MAX_WALL; t++) {
          cx += dx;
          cy += dy;
          if (cx < 0 || cy < 0 || cx >= w || cy >= h) break;
          const k = cy * w + cx;
          if (open(type[k])) {
            outside = seen[k] !== mark;
            break;
          }
        }
        if (!outside) continue;
        if (need < weakest) {
          weakest = need;
          weak.length = 0;
        }
        weak.push(wall);
      }
    }
    // burst around one point so it reads as a rupture, not scattered pinholes
    if (weak.length) {
      const at = (grid.data.length + mark * 7) % weak.length;
      for (let b = 0; b < MAX_BREAKS && b < weak.length; b++) breaks.push(weak[(at + b) % weak.length]);
    }
  }
  return breaks;
}
