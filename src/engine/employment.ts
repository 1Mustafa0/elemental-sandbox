/**
 * Employment: the village opens posts according to what it needs, and the chief fills them
 * with whoever suits each one best. The player may appoint people by hand instead.
 */
import type { BodyState, Entity } from '../types/sandbox';
import { JOBS, type Job, type Store } from './humanTown';
import { wantsWork } from './humanWorks';
import { HOUSE_COST } from './humanLife';
import type { Trait } from './humanCivic';

export const JOB_AR: Record<Job, { name: string; does: string; icon: string }> = {
  farmer: { name: 'مزارع', does: 'بيزرع ويحصد ويجمع الأكل', icon: '🌾' },
  builder: { name: 'بنّاء', does: 'بيبني ويصلّح ويرصف', icon: '🔨' },
  gatherer: { name: 'جامع موارد', does: 'بيجيب الخشب والحجر ويشتغل في المنجم', icon: '🪓' },
  firefighter: { name: 'إطفائي', does: 'بيطفي الحرايق بسرعة أكبر', icon: '🚒' },
};

/** The trait that makes a person take to a job. */
const SUITS: Record<Job, Trait> = { farmer: 'hardy', builder: 'diligent', gatherer: 'curious', firefighter: 'friendly' };

/** Ticks in a trade before someone is seasoned, then expert. */
const SEASONED = 14400;
export const EXPERT = SEASONED * 3;
export const rankOf = (b: BodyState, job: Job): string => {
  const t = b.xp?.[job] ?? 0;
  return t >= EXPERT ? 'خبير' : t >= SEASONED ? 'متمرس' : 'مبتدئ';
};
export const isExpert = (b: BodyState): boolean => !!b.job && (b.xp?.[b.job] ?? 0) >= EXPERT;

export type Pressure = { food: boolean; fire: boolean };

/** How many hands each job calls for, adding up to the number of grown people. */
export function openings(store: Store, grown: Entity[], now: Pressure): Record<Job, number> {
  const want: Record<Job, number> = { farmer: 0, builder: 0, gatherer: 0, firefighter: 0 };
  let left = grown.length;
  const take = (job: Job): void => {
    if (left <= 0) return;
    want[job]++;
    left--;
  };
  // the basics first
  take('farmer');
  take('builder');
  take('gatherer');
  take('firefighter');
  // then whatever is pressing
  if (now.fire) take('firefighter');
  if (now.food) take('farmer');
  if (grown.some((e) => (e.body!.built ?? 0) < HOUSE_COST) || store.works?.some(wantsWork)) take('builder');
  // and the rest are shared round
  for (let k = 0; left > 0; k++) take((['gatherer', 'farmer', 'builder'] as const)[k % 3]);
  return want;
}

/**
 * Move one person from an over-staffed job to a short-handed one: the best fitted by
 * experience and nature. The chief and those the player appointed stay where they are.
 */
export function hire(store: Store, grown: Entity[], chief: number | undefined, now: Pressure): { who: Entity; job: Job } | undefined {
  const want = openings(store, grown, now);
  const have = (job: Job) => grown.filter((e) => e.body!.job === job).length;
  const short = JOBS.filter((j) => have(j) < want[j]).sort((a, b) => (have(a) - want[a]) - (have(b) - want[b]));
  for (const job of short) {
    const fit = (e: Entity) => (e.body!.xp?.[job] ?? 0) + (e.body!.trait === SUITS[job] ? SEASONED : 0);
    const who = grown
      .filter((e) => e.id !== chief && !e.body!.pinned && e.body!.job && have(e.body!.job) > want[e.body!.job])
      .sort((a, b) => fit(b) - fit(a) || a.id - b.id)[0];
    if (who) {
      who.body!.job = job;
      who.body!.goal = undefined;
      return { who, job };
    }
  }
  return undefined;
}

/** The player gives someone a job and it sticks; with no job the chief decides again. */
export function appoint(b: BodyState, job: Job | undefined): void {
  b.pinned = job !== undefined;
  if (job && b.job !== job) {
    b.job = job;
    b.goal = undefined;
  }
}
