import { BodyState, Entity } from '../types/sandbox';

/** How well two people must know each other to call it friendship. */
export const FRIEND_AT = 15;
const GRIEF_TICKS = 2400;

export const bondWith = (b: BodyState, id: number): number => b.bonds?.[id] ?? 0;

/** Written as a new object each time, so an undo snapshot never shares it. */
export const warm = (b: BodyState, id: number, by: number): void => {
  b.bonds = { ...b.bonds, [id]: Math.min(100, bondWith(b, id) + by) };
};

export function bestFriend(b: BodyState): number | undefined {
  let best: number | undefined;
  let most = FRIEND_AT;
  for (const [id, bond] of Object.entries(b.bonds ?? {})) {
    if (bond >= most) {
      most = bond;
      best = Number(id);
    }
  }
  return best;
}

/** How someone feels, from what they lack and what they have. */
function moodTarget(b: BodyState): number {
  let mood = 85;
  mood -= Math.max(0, (b.thirst ?? 0) - 40) * 0.6;
  mood -= Math.max(0, (b.hunger ?? 0) - 40) * 0.6;
  mood -= Math.max(0, (b.tired ?? 0) - 60) * 0.4;
  mood -= (100 - b.health) * 0.5;
  if (b.alarm !== undefined) mood -= 30;
  if (b.grief) mood -= 40;
  if (bestFriend(b) !== undefined) mood += 15;
  return Math.max(0, Math.min(100, mood));
}

/**
 * Every half second of village life: people who spend time together grow close,
 * the fed share with the hungry, and a death is felt by those who knew them.
 */
export function socialStep(entities: Entity[]): void {
  const all = entities.filter((e) => e.body?.kind === 'human');
  const people = all.filter((e) => e.body!.alive);

  for (const gone of all) {
    const g = gone.body!;
    if (g.alive || g.mourned) continue;
    g.mourned = true;
    for (const e of people) if (bondWith(e.body!, gone.id) >= FRIEND_AT) e.body!.grief = GRIEF_TICKS;
  }

  for (const e of people) {
    const b = e.body!;
    if (b.grief) b.grief = Math.max(0, b.grief - 30);
    if (b.gave) b.gave = Math.max(0, b.gave - 30);
    for (const o of people) {
      if (o === e || Math.abs(o.body!.pts[2].x - b.pts[2].x) > 10 || b.alarm !== undefined) continue;
      warm(b, o.id, (b.act === 'talk' ? 1.5 : 0.25) * (b.trait === 'friendly' ? 2 : 1));
    }
    b.mood = (b.mood ?? 75) + (moodTarget(b) - (b.mood ?? 75)) * 0.1;
  }

  // a meal handed to someone who has none
  for (const e of people) {
    const b = e.body!;
    if ((b.hunger ?? 0) <= 60 || (b.food ?? 0) > 0) continue;
    const giver = people.find(
      (o) => o !== e && (o.body!.food ?? 0) > 0 && (o.body!.hunger ?? 0) < 50 && Math.abs(o.body!.pts[2].x - b.pts[2].x) <= 12
    );
    if (!giver) continue;
    const g = giver.body!;
    g.food = g.food! - 1;
    g.gave = 120;
    b.hunger = Math.max(0, (b.hunger ?? 0) - 45);
    warm(b, giver.id, 12);
    warm(g, e.id, 6);
  }
}
