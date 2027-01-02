import { record } from './techTree';
import { has } from './techTree';
/**
 * Staying alive: going without can now kill (unless switched off), the village keeps a hearth
 * through the cold, and one of them tends whoever is badly off.
 */
import type { BodyState, Entity } from '../types/sandbox';
import type { Grid } from './grid';
import { storeOf, type Store } from './humanTown';

/** A log keeps the hearth going this long. */
export const LOG_BURNS = 1800;
/** How near the hearth its warmth reaches. */
export const HEARTH_REACH = 14;
/** Below this health someone is in need of tending. */
const POORLY = 65;

export const mortal = (store: Store): boolean => !store.marks?.gentle;

export const byHearth = (grid: Grid, x: number): boolean => {
  const h = storeOf(grid).hearth;
  return !!h && h.lit > 0 && Math.abs(x - h.x) <= HEARTH_REACH;
};

/** Parched or starving: health runs down slowly, leaving plenty of time to help. */
export function goWithout(b: BodyState, grid: Grid): void {
  if ((b.thirst ?? 0) < 100 && (b.hunger ?? 0) < 100) return;
  // thirst kills in a day or so; an empty belly takes several
  if (b.health > (mortal(storeOf(grid)) ? 0 : 30)) b.health -= (b.thirst ?? 0) >= 100 ? 0.008 : 0.003;
  if (b.health <= 0) b.alive = false;
}

/** The danger someone is in, as the sign shown over their head. */
export function perilOf(b: BodyState): string | undefined {
  if (b.health < 35) return '🤕';
  if ((b.thirst ?? 0) > 90) return '💧❗';
  if ((b.hunger ?? 0) > 90) return '🍞❗';
  if ((b.cold ?? 0) > 85 && !b.indoors) return '🥶';
  return undefined;
}

/** The one who most needs tending, apart from the healer. */
export function patientOf(people: Entity[], healer: Entity): Entity | undefined {
  return people
    .filter((e) => e !== healer && e.body?.kind === 'human' && e.body.alive && (e.body.health < POORLY || (!!e.body.treated && e.body.health < 85) || (e.body.thirst ?? 0) > 95 || (e.body.hunger ?? 0) > 95))
    .sort((a, b) => a.body!.health - b.body!.health)[0];
}

/** One tick of care at the patient's side. Returns true while there is still something to do. */
export function tend(grid: Grid, patient: BodyState): boolean {
  const store = storeOf(grid);
  if ((patient.thirst ?? 0) > 60) patient.thirst = 30;
  if ((patient.hunger ?? 0) > 60 && store.food > 0) {
    store.food--;
    patient.hunger = Math.max(0, (patient.hunger ?? 0) - 45);
  }
  patient.health = Math.min(100, patient.health + (has(store, 'herbs') ? 0.06 : 0.04) + (has(store, 'medicine') ? 0.05 : 0) + (store.works?.some((w) => w.kind === 'healer' && w.done >= 1) ? 0.02 : 0));
  return patient.health < 85;
}

/** Choose the healer, keep the hearth and record who is in danger. Runs every half second. */
export function survivalStep(people: Entity[], grid: Grid, note: (text: string) => void, name: (id: number) => string): void {
  const store = storeOf(grid);
  const grown = people.filter((e) => e.body!.size === undefined);
  if (!grown.some((e) => e.body!.healer) && grown.length > 2) {
    const pick = grown.find((e) => !e.body!.chief && e.body!.trait === 'friendly') ?? grown.find((e) => !e.body!.chief);
    if (pick) {
      pick.body!.healer = true;
      note(`🩹 ${name(pick.id)} became the healer`);
    }
  }
  for (const e of people) {
    const b = e.body!;
    const bad = b.health < 35 || (b.thirst ?? 0) >= 100 || (b.hunger ?? 0) >= 100;
    if (bad && !b.imperilled) note(`⚠️ ${name(e.id)} is in danger`);
    b.imperilled = bad || (b.imperilled === true && b.health < 70);
  }

  const wintry = people.some((e) => e.body!.winter);
  if (wintry && !store.hearth) {
    // out in the open beside the meeting place, or by the first doorstep
    const home = grown.find((e) => e.body!.home !== undefined && e.body!.homeY !== undefined)?.body;
    const x = store.x >= 0 ? store.x + 12 : home ? home.home! + 24 : undefined;
    const floor = store.x >= 0 ? store.floor : home?.homeY;
    if (x !== undefined && floor !== undefined && x < grid.width - 2) store.hearth = { x, floor, lit: 0 };
  }
  const h = store.hearth;
  if (!h) return;
  h.lit = Math.max(0, h.lit - 30);
  if (wintry && h.lit === 0) {
    // the woodpile feeds it
    if (store.wood > 0) {
      store.wood--;
      h.lit = LOG_BURNS;
    } else if ((store.mats?.wood ?? 0) > 0) {
      store.mats!.wood!--;
      record(store, 'wood', -1, 'نار القرية');
      h.lit = LOG_BURNS;
    }
  }
}
