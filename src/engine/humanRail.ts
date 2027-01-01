/**
 * The steam railway: once the village knows it, a locomotive runs between the mine and the store,
 * loading the heap of ore at one end and setting it down at the other. No porter is needed.
 */
import type { Grid } from './grid';
import type { Store } from './humanTown';
import { has, record, type Raw } from './techTree';

/** Cells a tick, and how long it stands at each end. */
const SPEED = 0.22;
const HALT = 300;
/** What the wagons take. */
export const TRAIN_LOAD = 40;

/** The ends of the line, store first. Undefined where there is nowhere to run. */
export function line(store: Store): { from: number; to: number; floor: number } | undefined {
  if (!has(store, 'railway') || !store.mine) return undefined;
  const to = store.mine.x0 - 2;
  // the station stands by the store; with no store, or one hard by the mine, at the head of the street
  const from = store.x >= 0 && to - store.x > 40 ? store.x : store.road ? store.road.x0 + 36 : -1;
  return from >= 0 && to - from > 40 ? { from, to, floor: store.mine.floor } : undefined;
}

/** Where the front of the train is, and what it is doing. It is worked out from the clock alone. */
export function trainAt(l: { from: number; to: number }, tick: number): { x: number; dir: 1 | -1; halt: 'mine' | 'store' | undefined } {
  const run = Math.ceil((l.to - l.from) / SPEED);
  let t = tick % (2 * (run + HALT));
  if (t < HALT) return { x: l.from, dir: 1, halt: 'store' };
  t -= HALT;
  if (t < run) return { x: l.from + t * SPEED, dir: 1, halt: undefined };
  t -= run;
  if (t < HALT) return { x: l.to, dir: -1, halt: 'mine' };
  return { x: l.to - (t - HALT) * SPEED, dir: -1, halt: undefined };
}

/** Loading and unloading, seen to at each village step. */
export function railStep(store: Store, _grid: Grid, tick: number): void {
  const l = line(store);
  if (!l) return;
  const at = trainAt(l, tick);
  if (at.halt === 'mine' && !store.wagons) {
    const load: Partial<Record<string, number>> = {};
    let room = TRAIN_LOAD;
    for (const [raw, have] of Object.entries(store.pile ?? {})) {
      const n = Math.min(room, have ?? 0);
      if (n <= 0) continue;
      load[raw] = n;
      store.pile![raw] = have! - n;
      room -= n;
    }
    if (room < TRAIN_LOAD) store.wagons = load;
  } else if (at.halt === 'store' && store.wagons) {
    for (const [raw, n] of Object.entries(store.wagons)) {
      (store.mats ??= {})[raw] = (store.mats[raw] ?? 0) + n!;
      record(store, raw as Raw, n!);
    }
    store.wagons = undefined;
  }
}
