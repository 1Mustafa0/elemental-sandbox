import { MAT } from '../types/sandbox';
import type { Grid } from './grid';
import type { Store } from './humanTown';

/**
 * The village's technology tree, worked out in the background from what people dig and carry home.
 * Rules it follows: a step needs what historically came before it (fire before the kiln, the kiln
 * and charcoal before smelting, copper before iron); every step changes what people can do; and it
 * branches, so what the village learns next depends on what the land holds and what it is short of.
 */

export type Raw = 'wood' | 'stone' | 'clay' | 'coal' | 'copper' | 'iron';
export const RAWS: Raw[] = ['wood', 'stone', 'clay', 'coal', 'copper', 'iron'];
export const RAW_ICON: Record<Raw, string> = { wood: '🪵', stone: '🪨', clay: '🟤', coal: '⚫', copper: '🟠', iron: '⚙️' };

export type TechId = 'fire' | 'pottery' | 'charcoal' | 'farming' | 'kiln' | 'copper' | 'iron';

export interface Tech {
  id: TechId;
  name: string;
  needs: TechId[];
  cost: Partial<Record<Raw, number>>;
  gives: string;
}

export const TREE: Tech[] = [
  { id: 'fire', name: 'Fire keeping', needs: [], cost: { wood: 4 }, gives: 'the cold bites slower' },
  { id: 'pottery', name: 'Pottery', needs: ['fire'], cost: { clay: 6, wood: 2 }, gives: 'jars keep more bread' },
  { id: 'charcoal', name: 'Charcoal', needs: ['fire'], cost: { wood: 6, coal: 4 }, gives: 'warmer still, and fuel to smelt with' },
  { id: 'farming', name: 'Irrigation', needs: ['pottery'], cost: { clay: 4, wood: 4 }, gives: 'more grain from each stalk' },
  { id: 'kiln', name: 'Kiln', needs: ['pottery'], cost: { clay: 10, wood: 4 }, gives: 'heat enough for metal' },
  { id: 'copper', name: 'Copper tools', needs: ['kiln', 'charcoal'], cost: { copper: 6, coal: 4 }, gives: 'bigger loads' },
  { id: 'iron', name: 'Iron tools', needs: ['copper'], cost: { iron: 8, coal: 6 }, gives: 'bigger loads and faster work' },
];

export const has = (store: Store, id: TechId): boolean => !!store.tech?.includes(id);
const open = (store: Store): Tech[] => TREE.filter((t) => !has(store, t.id) && t.needs.every((n) => has(store, n)));
export const short = (store: Store, t: Tech, raw: Raw): number => Math.max(0, (t.cost[raw] ?? 0) - (store.mats?.[raw] ?? 0));

/**
 * What to work towards: of the steps now open, those whose materials the land can supply, led by
 * whatever answers the village's present trouble.
 */
export function nextTech(store: Store, season: string, available: (raw: Raw) => boolean): Tech | undefined {
  const can = open(store).filter((t) => RAWS.every((r) => !short(store, t, r) || available(r)));
  const first: TechId[] = [];
  if (store.need === 'food' || store.need === 'mill') first.push('farming', 'pottery');
  if (season === 'Autumn' || season === 'Winter') first.push('fire', 'charcoal');
  return can.find((t) => first.includes(t.id)) ?? can[0];
}

/** Pay for every step that is now affordable; returns the ones just learned. */
export function learn(store: Store): Tech[] {
  const done: Tech[] = [];
  for (const t of open(store)) {
    if (RAWS.some((r) => short(store, t, r) > 0)) continue;
    for (const r of RAWS) if (t.cost[r]) store.mats![r] = (store.mats![r] ?? 0) - t.cost[r]!;
    (store.tech ??= []).push(t.id);
    done.push(t);
  }
  return done;
}

/** 0 before metal, 1 copper, 2 iron. */
export const metalAge = (store: Store): 0 | 1 | 2 => (has(store, 'iron') ? 2 : has(store, 'copper') ? 1 : 0);
export const foodRoom = (store: Store, base: number): number => base + (has(store, 'pottery') ? 15 : 0);

/** Seams that are dug out of the ground; wood and stone are found by the ordinary rules. */
export const SEAM: Partial<Record<Raw, number>> = { clay: MAT.CLAY, coal: MAT.COAL, copper: MAT.COPPER_ORE, iron: MAT.IRON_ORE };
export const isSeam = (raw: Raw) => (grid: Grid, i: number): boolean => grid.type[i] === SEAM[raw];
