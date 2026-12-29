import { survivalStep } from './humanSurvival';
import { bereave, funeralStep } from './humanBurial';
import { railStep } from './humanRail';
import { WORKS, worksStep } from './humanWorks';
import { AGE_INFO, ageOf, has, learn, metalAge } from './techTree';
/**
 * The life of the village as a community: ages and families, a chief who shares out the work,
 * what each person hopes for, and a log of what has happened.
 */
import { BodyState, Entity } from '../types/sandbox';
import type { Grid } from './grid';
import { bestFriend, bondWith, FRIEND_AT } from './humanBonds';
import { HOUSE_COST } from './humanLife';
import { storeOf, type Job, type Store } from './humanTown';
import { millDone } from './humanFarm';
import { seasonOf, weatherMode } from './weather';

const WOMEN = ['Mariam', 'Nour', 'Salma', 'Hana', 'Laila', 'Farida'];
const MEN = ['Omar', 'Youssef', 'Ali', 'Karim', 'Adam', 'Ziad'];
const FAMILIES = ['Hassan', 'Farouk', 'Nassar', 'Mansour', 'Saleh', 'Amin'];
export const personName = (id: number): string => (id % 2 === 0 ? WOMEN : MEN)[Math.floor(id / 2) % 6];
export const familyName = (n: number): string => FAMILIES[n % FAMILIES.length];

const DAY = 14400;
/** Grown this long, a person is an elder. */
export const ELDER_AGE = DAY * 4;
const ORDERS_EVERY = 600;
/** How long a new age is celebrated. */
export const FEAST_TICKS = 1800;
/** A life: grown, then an elder, then a few more days; herbs and a healer add one. */
export const lifespan = (id: number, store: Store): number => ELDER_AGE + DAY * (2 + ((id * 7) % 3) + (has(store, 'herbs') ? 1 : 0));
const LOG_LIMIT = 40;

export type Trait = 'curious' | 'friendly' | 'hardy' | 'diligent';
const TRAITS: Trait[] = ['curious', 'friendly', 'hardy', 'diligent'];
export type Dream = 'friend' | 'family' | 'child' | 'idea' | 'tools';
const DREAMS: Dream[] = ['friend', 'family', 'child', 'idea', 'tools'];
export const DREAM_TEXT: Record<Dream, string> = {
  friend: 'Find a true friend', family: 'Marry', child: 'Raise a child', idea: 'Think of something new', tools: 'Make a tool',
};
const IDEA_TEXT: Array<[number, string]> = [
  [1, 'stone tools'], [2, 'a firebreak'], [4, 'the well'], [8, 'warm coats'], [16, 'the plough'], [32, 'the handcart'],
];
const JOB_TEXT: Record<Job, string> = { builder: 'build', farmer: 'farm', firefighter: 'watch for fire', gatherer: 'gather' };

export const stageOf = (b: BodyState): 'Child' | 'Adult' | 'Elder' =>
  b.size !== undefined ? 'Child' : (b.age ?? 0) >= ELDER_AGE ? 'Elder' : 'Adult';

export function note(store: Store, tick: number, text: string): void {
  store.log = [...(store.log ?? []), { day: Math.floor(tick / DAY) + 1, text }].slice(-LOG_LIMIT);
}

/** Someone, their parent and their grandparent. */
function forebears(everyone: Entity[], id: number): number[] {
  const out = [id];
  let at: number | undefined = id;
  for (let k = 0; k < 2 && at !== undefined; k++) {
    at = everyone.find((e) => e.id === at)?.body?.parent;
    if (at !== undefined) out.push(at);
  }
  return out;
}

const x = (e: Entity): number => e.body!.pts[2].x;

/** Two grown friends, each with a roof and not of one household, set up home together. */
function marry(people: Entity[], everyone: Entity[], store: Store, tick: number): void {
  const single = (e: Entity): boolean => {
    const b = e.body!;
    return b.size === undefined && b.spouse === undefined && (b.built ?? 0) >= HOUSE_COST && b.home !== undefined;
  };
  for (const wife of people) {
    if (wife.id % 2 !== 0 || !single(wife)) continue;
    const w = wife.body!;
    const husband = people.find((e) => {
      if (e.id % 2 !== 1 || !single(e)) return false;
      const m = e.body!;
      // no one marries within two generations of a shared forebear
      const theirs = forebears(everyone, e.id);
      if (forebears(everyone, wife.id).some((id) => theirs.includes(id))) return false;
      return bondWith(w, e.id) >= FRIEND_AT && bondWith(m, wife.id) >= FRIEND_AT;
    });
    if (!husband) continue;
    const m = husband.body!;
    w.spouse = husband.id;
    m.spouse = wife.id;
    // an empty house is taken first; otherwise he moves into hers
    const old = [w.home!, m.home!];
    const spare = store.vacant?.[0];
    const home = spare ?? { x: w.home!, floor: w.homeY! };
    if (spare) store.vacant = store.vacant!.slice(1);
    const movers = people.filter((e) => e === wife || e === husband || (e.body!.size !== undefined && (e.body!.parent === wife.id || e.body!.parent === husband.id)));
    const floors = [w.homeY!, m.homeY!];
    for (const e of movers) Object.assign(e.body!, { home: home.x, homeY: home.floor, built: HOUSE_COST, goal: undefined });
    old.forEach((h, i) => {
      if (h !== home.x && !people.some((e) => e.body!.home === h) && !store.vacant?.some((v) => v.x === h)) {
        store.vacant = [...(store.vacant ?? []), { x: h, floor: floors[i] }];
      }
    });
    note(store, tick, `💍 ${personName(wife.id)} and ${personName(husband.id)} married`);
    return;
  }
}

/** The chief moves a hand to wherever the village is short. */
function orders(people: Entity[], grid: Grid, store: Store, tick: number, chief: Entity): void {
  const grown = people.filter((e) => e.body!.size === undefined);
  const autumn = weatherMode(grid) === 'auto' && seasonOf(tick) === 'Autumn';
  const want: Job | undefined =
    store.need === 'shelter' ? 'builder' : store.need === 'food' || store.need === 'mill' || autumn ? 'farmer' : undefined;
  if (!want || grown.filter((e) => e.body!.job === want).length >= 2) return;
  const spare = grown.find((e) => {
    const j = e.body!.job;
    return e !== chief && j !== want && grown.filter((o) => o.body!.job === j).length >= 2;
  });
  if (!spare) return;
  spare.body!.job = want;
  spare.body!.goal = undefined;
  note(store, tick, `📣 Chief ${personName(chief.id)} sent ${personName(spare.id)} to ${JOB_TEXT[want]}`);
}

function dreamMet(people: Entity[], e: Entity): boolean {
  const b = e.body!;
  switch (b.dream) {
    case 'friend': return bestFriend(b) !== undefined;
    case 'family': return b.spouse !== undefined;
    case 'child': return people.some((o) => o.body!.parent === e.id || (b.spouse !== undefined && o.body!.parent === b.spouse));
    case 'idea': return !!b.thought;
    case 'tools': return !!(b.axe || b.hoe || b.shovel || b.pick);
    default: return false;
  }
}

/** Runs every half second with the rest of village life. */
export function civicStep(entities: Entity[], grid: Grid, tick: number): void {
  const store = storeOf(grid);
  const all = entities.filter((e) => e.body?.kind === 'human');
  const people = all.filter((e) => e.body!.alive);

  for (const e of all) {
    const b = e.body!;
    if (b.alive || b.deathNoted) continue;
    b.deathNoted = true;
    const why = b.oldAge ? ' of old age' : (b.thirst ?? 0) >= 100 ? ' of thirst' : (b.hunger ?? 0) >= 100 ? ' of hunger' : (b.cold ?? 0) > 95 ? ' of the cold' : '';
    note(store, tick, `🕯️ ${personName(e.id)} died${why}`);
    bereave(people, e, store, tick);
  }
  if (people.length === 0) return;
  funeralStep(entities, grid, tick);

  const before = ageOf(store);
  for (const t of learn(store)) note(store, tick, `🔬 The village learned ${t.name}: ${t.gives}`);
  if (ageOf(store) !== before) {
    note(store, tick, `🎉 A new age: ${ageOf(store)} (${AGE_INFO[ageOf(store)].ar}). The village celebrates`);
    store.feast = { age: ageOf(store), until: tick + FEAST_TICKS };
    for (const e of people) {
      e.body!.mood = 100;
      e.body!.grief = 0;
    }
  }
  if (store.feast && tick >= store.feast.until) store.feast = undefined;
  for (const e of people) {
    e.body!.metal = metalAge(store);
    e.body!.miner = has(store, 'mining');
  }
  const up = (store.works ?? []).filter((w) => w.done >= 1).length;
  worksStep(store, grid, people);
  railStep(store, grid, tick);
  const built = (store.works ?? []).filter((w) => w.done >= 1);
  if (built.length > up) note(store, tick, `🏗️ The ${WORKS[built[built.length - 1].kind].name.toLowerCase()} is finished`);

  for (const e of people) {
    const b = e.body!;
    const child = b.size !== undefined;
    if (b.family === undefined) {
      const mother = people.find((o) => o.id === b.parent)?.body;
      const father = people.find((o) => o.id === mother?.spouse)?.body;
      b.family = father?.family ?? mother?.family ?? e.id;
      if (child && mother) note(store, tick, `👶 ${personName(e.id)} was born to ${personName(b.parent!)}`);
    }
    b.trait ??= TRAITS[(e.id * 7) % TRAITS.length];
    if (child) {
      b.young = true;
      continue;
    }
    if (b.young) {
      b.young = false;
      b.age = 0;
      note(store, tick, `🎓 ${personName(e.id)} is grown up`);
    }
    const before = b.age ?? (e.id * 977) % DAY;
    b.age = before + 30;
    if (before < ELDER_AGE && b.age >= ELDER_AGE) note(store, tick, `🧓 ${personName(e.id)} is now an elder`);
    // old age ends a life quietly
    if (b.age >= lifespan(e.id, store)) {
      b.oldAge = true;
      b.health = 0;
    }
    b.dream ??= DREAMS[(e.id * 3 + 1) % DREAMS.length];
    if (!b.dreamDone && dreamMet(people, e)) {
      b.dreamDone = true;
      b.mood = 100;
      note(store, tick, `⭐ ${personName(e.id)} got a wish: ${DREAM_TEXT[b.dream as Dream].toLowerCase()}`);
    }
    if (!b.roofNoted && (b.built ?? 0) >= HOUSE_COST) {
      b.roofNoted = true;
      note(store, tick, `🏠 ${personName(e.id)} has a home`);
    }
  }

  marry(people, all, store, tick);

  const marks = store.marks ?? {};
  if (!marks.field && store.field && has(store, 'farming')) note(store, tick, '🌱 A wheat field was marked out');
  if (!marks.mill && millDone(store)) note(store, tick, '🌬️ The windmill is finished');
  const fire = people.some((e) => e.body!.alarmFire);
  if (fire !== !!marks.fire) note(store, tick, fire ? '🔥 Fire! Everyone to the water' : '💧 The fire is out');
  const season = weatherMode(grid) === 'auto' ? seasonOf(tick) : undefined;
  if (season && marks.season && marks.season !== season) note(store, tick, `🗓️ ${season} has come`);
  store.marks = { gentle: marks.gentle, field: marks.field || !!store.field, mill: marks.mill || millDone(store), fire, season: season ?? marks.season };
  const known = people.reduce((n, e) => n | (e.body!.knows ?? 0), 0);
  for (const [bit, text] of IDEA_TEXT) {
    if (!(known & bit) || (store.ideas ?? 0) & bit) continue;
    const who = people.find((e) => e.body!.thought && (e.body!.knows ?? 0) & bit);
    note(store, tick, `💡 ${who ? `${personName(who.id)} thought of` : 'The village learnt'} ${text}`);
  }
  store.ideas = (store.ideas ?? 0) | known;

  let chief = people.find((e) => e.id === store.chief && e.body!.size === undefined);
  if (!chief) {
    const weight = (b: BodyState) => (b.craft ?? 0) * 100 + (b.age ?? 0) / 100;
    chief = people.filter((e) => e.body!.size === undefined).sort((a, b) => weight(b.body!) - weight(a.body!) || x(a) - x(b))[0];
    if (!chief) return;
    store.chief = chief.id;
    note(store, tick, `👑 ${personName(chief.id)} is the village chief`);
  }
  for (const e of people) e.body!.chief = e === chief;
  survivalStep(people, grid, (text) => note(store, tick, text), personName);
  if (tick % ORDERS_EVERY === 0) orders(people, grid, store, tick, chief);
}
