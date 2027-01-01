/**
 * Who works where. Resource gatherers each follow one craft (woodcutter, stonecutter or miner),
 * and everyone with a trade has a place of work to go to when there is nothing more pressing.
 */
import type { BodyState, Entity } from '../types/sandbox';
import { has } from './techTree';
import type { Store } from './humanTown';
import { WORKS, type Work, type WorkKind, wantsWork } from './humanWorks';

export type Craft = 'lumber' | 'mason' | 'miner';

export const CRAFT_AR: Record<Craft, string> = { lumber: 'حطّاب', mason: 'حجّار', miner: 'عامل منجم' };

const working = (e: Entity): boolean => !!e.body?.alive && e.body.size === undefined && e.body.job === 'gatherer';

/** Each gatherer takes the craft with the fewest hands; whoever leaves the trade drops it. */
export function assignCrafts(store: Store, people: Entity[]): void {
  const crafts: Craft[] = has(store, 'mining') ? ['lumber', 'miner', 'mason'] : ['lumber', 'mason'];
  const count = (c: Craft) => people.filter((e) => working(e) && e.body!.speciality === c).length;
  for (const e of people) {
    const b = e.body!;
    if (!working(e)) {
      b.speciality = undefined;
      continue;
    }
    if (b.speciality && crafts.includes(b.speciality)) continue;
    b.speciality = crafts.reduce((a, c) => (count(c) < count(a) ? c : a));
  }
}

/** Whether this work falls to them: it is their craft, or nobody follows that craft. */
export const takesOn = (b: BodyState, people: Entity[], craft: Craft): boolean =>
  b.job === 'gatherer' && (b.speciality === craft || !people.some((e) => working(e) && e.body!.speciality === craft));

const finished = (store: Store, kind: WorkKind): Work | undefined => store.works?.find((w) => w.kind === kind && w.done >= 1);
const doorOf = (w: Work): number => w.x + (WORKS[w.kind].wide >> 1);

/** Where the sick are taken, once it is built. */
export function hospitalDoor(store: Store): number {
  const w = finished(store, 'healer');
  return w ? doorOf(w) : -1;
}

/** The column of their place of work, or -1 while there is none. */
export function workPost(store: Store, b: BodyState): number {
  const at = (kind: WorkKind): number => {
    const w = finished(store, kind);
    return w ? doorOf(w) : -1;
  };
  if (b.healer) return at('healer');
  if (b.job === 'farmer') return store.field ? store.field.x + 4 : store.mill ? store.mill.x + 4 : -1;
  if (b.job === 'builder') {
    const site = store.works?.find(wantsWork);
    return site ? doorOf(site) : at('carpentry');
  }
  if (b.job === 'firefighter') return at('station');
  if (b.speciality === 'lumber') return store.grove ? store.grove.x + (store.grove.wide >> 1) : at('lodge');
  if (b.speciality === 'mason') return at('stoneyard');
  if (b.speciality === 'miner') {
    if (store.mine) return store.mine.x0 + 3;
    const gallery = store.bores?.find((o) => o.floors.length);
    return gallery ? gallery.x - gallery.dir * 4 : -1;
  }
  return -1;
}
