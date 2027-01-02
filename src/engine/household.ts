/**
 * Home life: whoever wakes in their own bed has breakfast and leaves with a water skin and a
 * packed meal, and so has no need to walk away from their work when thirsty. The water at home
 * is kept in a jar that somebody in the house has to fill.
 */
import type { BodyState } from '../types/sandbox';
import type { Store } from './humanTown';

/** Mornings one filling of the jar serves. */
export const JAR = 6;
export const jarOf = (store: Store, home: number): number => store.jars?.[home] ?? 0;

export function morning(store: Store, b: BodyState): void {
  if (b.home === undefined) return;
  const water = jarOf(store, b.home);
  if (water > 0) {
    (store.jars ??= {})[b.home] = water - 1;
    b.thirst = Math.min(b.thirst ?? 0, 2);
    b.flask = 2;
  }
  // (one portion covers breakfast and what is packed; not wasted on the already full)
  if (store.food > 2 && (b.hunger ?? 0) > 20) {
    store.food--;
    b.hunger = Math.min(b.hunger ?? 0, 2);
    b.lunch = 1;
  }
}

/** A pull at the water skin, or a bite of what was packed, without leaving the job. */
export function provisions(b: BodyState): void {
  if (b.sip) b.sip--;
  if (b.act === 'sleep' || b.alarm !== undefined) return;
  if ((b.thirst ?? 0) > 45 && (b.flask ?? 0) > 0) {
    b.thirst = b.thirst! - 40;
    b.flask!--;
    b.sip = 100;
    b.drank = true;
  }
  if ((b.hunger ?? 0) > 45 && (b.lunch ?? 0) > 0) {
    b.hunger = b.hunger! - 45;
    b.lunch!--;
    b.sip = 100;
    b.drank = false;
  }
}
