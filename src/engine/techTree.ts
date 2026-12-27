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

export type TechId =
  | 'fire' | 'stonework' | 'baskets' | 'pottery' | 'charcoal'
  | 'farming' | 'herbs' | 'oven' | 'wheel' | 'props' | 'plough' | 'kiln' | 'bricks'
  | 'copper' | 'iron' | 'ironplough' | 'steel';

export type Age = 'Stone age' | 'Farming age' | 'Metal age';
export const AGES: Age[] = ['Stone age', 'Farming age', 'Metal age'];

export interface Tech {
  id: TechId;
  age: Age;
  name: string;
  needs: TechId[];
  cost: Partial<Record<Raw, number>>;
  gives: string;
}

/** Listed in the order a village takes them up when nothing presses. */
export const TREE: Tech[] = [
  { id: 'fire', age: 'Stone age', name: 'Fire keeping', needs: [], cost: { wood: 4 }, gives: 'the cold bites slower' },
  { id: 'stonework', age: 'Stone age', name: 'Stone tools', needs: [], cost: { wood: 2, stone: 4 }, gives: 'more cut in each trip' },
  { id: 'baskets', age: 'Stone age', name: 'Baskets', needs: [], cost: { wood: 6 }, gives: 'less grain dropped at harvest' },
  { id: 'pottery', age: 'Stone age', name: 'Pottery', needs: ['fire'], cost: { clay: 4, wood: 2 }, gives: 'jars keep more bread' },
  { id: 'charcoal', age: 'Stone age', name: 'Charcoal', needs: ['fire'], cost: { wood: 10 }, gives: 'wood baked into hotter fuel' },
  { id: 'farming', age: 'Farming age', name: 'Irrigation', needs: ['pottery'], cost: { clay: 2, wood: 4 }, gives: 'more grain from each stalk' },
  { id: 'kiln', age: 'Farming age', name: 'Kiln', needs: ['pottery'], cost: { clay: 8, wood: 4 }, gives: 'heat enough for metal' },
  { id: 'wheel', age: 'Farming age', name: 'Wheel', needs: ['stonework'], cost: { wood: 10 }, gives: 'carts carry more' },
  { id: 'herbs', age: 'Farming age', name: 'Herbal medicine', needs: ['pottery'], cost: { clay: 2, wood: 4 }, gives: 'the sick mend faster' },
  { id: 'oven', age: 'Farming age', name: 'Bread oven', needs: ['pottery'], cost: { clay: 4, stone: 4 }, gives: 'more bread from each sack' },
  { id: 'plough', age: 'Farming age', name: 'Plough', needs: ['stonework', 'farming'], cost: { wood: 8, stone: 2 }, gives: 'deeper furrows, more grain' },
  { id: 'props', age: 'Farming age', name: 'Mine props', needs: ['stonework'], cost: { wood: 8, stone: 4 }, gives: 'safer digging, more ore' },
  { id: 'bricks', age: 'Farming age', name: 'Brickwork', needs: ['kiln'], cost: { clay: 6 }, gives: 'brick hearths hold the warmth' },
  { id: 'copper', age: 'Metal age', name: 'Copper smelting', needs: ['kiln', 'charcoal'], cost: { copper: 6, coal: 4 }, gives: 'copper tools: bigger loads' },
  { id: 'iron', age: 'Metal age', name: 'Iron smelting', needs: ['copper'], cost: { iron: 8, coal: 6 }, gives: 'iron tools: faster work' },
  { id: 'ironplough', age: 'Metal age', name: 'Iron plough', needs: ['iron', 'farming'], cost: { iron: 4, wood: 4 }, gives: 'the richest harvests' },
  { id: 'steel', age: 'Metal age', name: 'Steel', needs: ['iron'], cost: { iron: 6, coal: 8 }, gives: 'the strongest tools' },
];

export const has = (store: Store, id: TechId): boolean => !!store.tech?.includes(id);
/** How many of these steps are known; each adds its own share to a job. */
export const known = (store: Store, ...ids: TechId[]): number => ids.filter((id) => has(store, id)).length;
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
