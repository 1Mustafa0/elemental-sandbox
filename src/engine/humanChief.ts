/**
 * The chief's counsel. The rules of the village cover the ordinary run of things; when somebody
 * stays in trouble that those rules have not got them out of, the situation is put to Claude,
 * which answers with a few orders the village knows how to carry out. It decides, the game does.
 */
import { Entity, MAT, type BodyState } from '../types/sandbox';
import type { Grid } from './grid';
import { MAT_STATE, STATE_GAS, STATE_LIQUID, STATE_POWDER, STATE_SOLID } from './materialsTable';
import { note, personName } from './humanCivic';
import { inMine } from './humanDig';
import { PART_MIN } from './plantShape';
import { storeOf } from './humanTown';
import type { XorShift32 } from './rng';

export type Act = 'fill' | 'clear' | 'wall' | 'supply' | 'goto';
export interface Order {
  act: Act;
  x: number;
  person?: number;
  /** Village steps before it is given up. */
  left: number;
}

/** How long somebody has to stay in trouble before it counts as beyond the rules (15 s at ×1). */
const PATIENCE = 900;
const since = new WeakMap<Grid, Map<number, number>>();

const at = (b: BodyState): { x: number; head: number; feet: number } => {
  const ys = b.pts.map((p) => p.y);
  return { x: Math.round(b.pts[2].x), head: Math.round(Math.min(...ys)), feet: Math.round(Math.max(...ys)) };
};

/** The level the village stands on. */
function street(grid: Grid, people: Entity[]): number {
  const s = storeOf(grid);
  return s.road?.floor ?? people.find((e) => e.body!.homeY !== undefined)?.body!.homeY ?? s.field?.floor ?? -1;
}

function troubleOf(grid: Grid, b: BodyState, floor: number): string | undefined {
  const p = at(b);
  if (p.x < 0 || p.x >= grid.width || p.head < 0 || p.head >= grid.height) return undefined;
  const over = MAT_STATE[grid.type[p.head * grid.width + p.x]];
  if (over === STATE_POWDER || over === STATE_SOLID && grid.seed[p.head * grid.width + p.x] < PART_MIN) return 'buried';
  if (floor >= 0 && p.feet > floor + 4 && !inMine(grid, p.x, p.feet)) return 'down in a hole';
  if ((b.thirst ?? 0) > 70) return 'badly thirsty, cannot get to water';
  if ((b.hunger ?? 0) > 78) return 'starving';
  if (b.health < 55) return 'badly hurt';
  return undefined;
}

const humans = (entities: Entity[]): Entity[] => entities.filter((e) => e.body?.kind === 'human' && e.body.alive);

/**
 * The situation in words and a small map, or null while the rules are coping. Call it now and
 * then: it also keeps count of how long each person has been in trouble.
 */
export function chiefReport(entities: Entity[], grid: Grid, tick: number): string | null {
  const people = humans(entities);
  let seen = since.get(grid);
  if (!seen) since.set(grid, (seen = new Map()));
  const floor = street(grid, people);
  const stuck: Array<{ e: Entity; why: string }> = [];
  for (const e of people) {
    const why = troubleOf(grid, e.body!, floor);
    if (!why) {
      seen.delete(e.id);
      continue;
    }
    const from = seen.get(e.id);
    // a smaller tick means the map was started afresh
    if (from === undefined || from > tick) seen.set(e.id, tick);
    else if (tick - from >= PATIENCE) stuck.push({ e, why });
  }
  if (!stuck.length) return null;

  const store = storeOf(grid);
  const focus = at(stuck[0].e.body!);
  const x0 = Math.max(0, Math.min(grid.width - 96, focus.x - 48));
  const base = floor >= 0 ? floor : focus.feet;
  const y0 = Math.max(0, base - 20);
  const rows: string[] = [];
  for (let y = y0; y < Math.min(grid.height, y0 + 40); y += 2) {
    let row = '';
    for (let x = x0; x < Math.min(grid.width, x0 + 96); x += 2) {
      const id = grid.type[y * grid.width + x];
      const st = MAT_STATE[id];
      const who = people.some((e) => Math.abs(at(e.body!).x - x) <= 1 && y >= at(e.body!).head && y <= at(e.body!).feet);
      row += who ? 'P' : id === MAT.FIRE || id === MAT.BLUE_FIRE || id === MAT.LAVA ? 'f' : st === STATE_LIQUID ? '~'
        : id === MAT.WOOD ? 'w' : st === STATE_POWDER ? ':' : st === STATE_SOLID ? '#' : st === STATE_GAS || id === MAT.EMPTY ? '.' : '?';
    }
    rows.push(row);
  }
  const all = people.map((e) => {
    const b = e.body!;
    const p = at(b);
    return `${e.id} ${personName(e.id)} x=${p.x} y=${p.feet} thirst=${Math.round(b.thirst ?? 0)} hunger=${Math.round(b.hunger ?? 0)} health=${Math.round(b.health)}${b.size !== undefined ? ' child' : ''}`;
  });
  return [
    'You are the chief of a tiny village in a side-view falling-sand game. y grows downward.',
    `Street level is y=${base}. Stores: stone=${store.stone} food=${store.food} timber=${store.logs ?? 0}.`,
    'People:',
    ...all,
    `In trouble the usual rules have not solved: ${stuck.map((s) => `${s.e.id} (${s.why})`).join(', ')}.`,
    `Map: top-left is x=${x0}, y=${y0}; each character is 2x2 cells. '.' air, '~' water, '#' rock, ':' soil or rubble, 'w' wood, 'f' fire, 'P' person.`,
    ...rows,
    'Orders your people can carry out, each at a column x:',
    'fill = pour earth into a hole in the street at x (it also lifts anyone down there);',
    'clear = dig away rubble, soil or loose wood above street level around x (and off anyone buried there);',
    'wall = raise a low stone wall at x against water or fire (needs stone);',
    'supply = take food and water to person (give their id);',
    'goto = send people (or one person id) to x, away from danger.',
    'Reply with only JSON: {"say":"one short sentence in Egyptian Arabic telling the village what you decided and why","orders":[{"act":"fill","x":120}]} with at most 3 orders. Use an empty list if nothing would help.',
  ].join('\n');
}

/** Takes the reply, keeps what makes sense and writes the chief's words in the village log. */
export function chiefObey(entities: Entity[], grid: Grid, tick: number, reply: unknown): { say: string; given: number } {
  const store = storeOf(grid);
  const r = (reply ?? {}) as { say?: unknown; orders?: unknown };
  const people = humans(entities);
  const floor = street(grid, people);
  const orders: Order[] = [];
  for (const o of Array.isArray(r.orders) ? r.orders.slice(0, 3) : []) {
    const act = o?.act as Act;
    if (!['fill', 'clear', 'wall', 'supply', 'goto'].includes(act)) continue;
    const person = people.find((e) => e.id === Number(o.person));
    const x = act === 'supply' && person ? at(person.body!).x : Math.round(Number(o.x));
    if (!Number.isFinite(x) || x < 1 || x > grid.width - 2 || (act === 'supply' && !person)) continue;
    // a hole is filled by the menders, who already know how
    if (act === 'fill') {
      if (floor >= 0) (store.ruins ??= []).push({ x0: Math.max(0, x - 10), x1: Math.min(grid.width, x + 11), floor, cells: [] });
    } else orders.push({ act, x, person: person?.id, left: 120 });
  }
  store.orders = orders;
  const say = typeof r.say === 'string' ? r.say.slice(0, 160) : '';
  if (say) note(store, tick, `👑 ${say}`);
  return { say, given: orders.length + (Array.isArray(r.orders) ? r.orders.filter((o) => o?.act === 'fill').length : 0) };
}

/** Orders run out after a minute. Called from the village step. */
export function ageOrders(grid: Grid): void {
  const s = storeOf(grid);
  if (s.orders) s.orders = s.orders.filter((o) => --o.left > 0);
}

/** One stroke of an order by the person standing at it. True once there is nothing left to do. */
export function orderStroke(grid: Grid, rng: XorShift32, order: Order, people: Entity[]): boolean {
  const store = storeOf(grid);
  const w = grid.width;
  const floor = street(grid, people);
  if (order.act === 'goto') return false; // stays there until the order runs out
  if (order.act === 'supply') {
    const b = people.find((e) => e.id === order.person)?.body;
    if (!b) return true;
    b.thirst = Math.max(0, (b.thirst ?? 0) - 60);
    if (store.food > 0) {
      store.food--;
      b.hunger = Math.max(0, (b.hunger ?? 0) - 55);
    }
    return true;
  }
  if (floor < 0) return true;
  if (order.act === 'wall') {
    for (let y = floor - 1; y >= Math.max(0, floor - 5); y--) {
      for (let x = order.x; x <= order.x + 1; x++) {
        const id = grid.type[y * w + x];
        if (MAT_STATE[id] === STATE_SOLID || MAT_STATE[id] === STATE_POWDER) continue;
        if (store.stone <= 0) return true;
        store.stone--;
        grid.setCell(x, y, MAT.STONE, rng);
        grid.seed[y * w + x] %= PART_MIN;
        grid.wakeCell(x, y);
        return false;
      }
    }
    return true;
  }
  // clear: the top of the heap first, and never anything that is part of a building
  let bite = 8;
  for (let y = Math.max(0, floor - 14); y < floor && bite > 0; y++) {
    for (let x = Math.max(0, order.x - 4); x <= Math.min(w - 1, order.x + 4) && bite > 0; x++) {
      const i = y * w + x;
      const id = grid.type[i];
      if (MAT_STATE[id] !== STATE_POWDER && !(id === MAT.WOOD && grid.seed[i] < PART_MIN)) continue;
      grid.setCell(x, y, MAT.EMPTY, rng);
      grid.wakeCell(x, y);
      bite--;
    }
  }
  return bite === 8;
}
