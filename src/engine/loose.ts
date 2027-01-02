/**
 * Things left lying about that the village can use: salt keeps food from spoiling, ash spread on
 * the field fattens the sheaves, and oil burns in lanterns until there is electric light.
 */
import { Entity, MAT, type BodyState } from '../types/sandbox';
import type { Grid } from './grid';
import { storeOf, type Store } from './humanTown';
import { HOUSE_COST, DOOR_X } from './humanHouse';
import { addLight } from './nightDraw';
import { has } from './techTree';

export type Loose = 'salt' | 'ash' | 'oil';
const KIND: Record<number, Loose> = { [MAT.SALT]: 'salt', [MAT.ASH]: 'ash', [MAT.OIL]: 'oil' };
export const LOOSE_AR: Record<Loose, string> = { salt: 'ملح', ash: 'رماد', oil: 'زيت' };
const COLOUR: Record<Loose, string> = { salt: '#f4f6fa', ash: '#73757c', oil: '#4a3a2c' };
/** How much one person carries, and how much the village cares to keep. */
const ARMFUL = 12;
const ENOUGH = 40;

/** Part of a heap worth carrying off; a stray fleck is left where it is. */
export const isLoose = (grid: Grid, i: number): boolean => {
  const kind = KIND[grid.type[i]];
  if (!kind || (storeOf(grid).stock?.[kind] ?? 0) >= ENOUGH) return false;
  const below = i + grid.width;
  if (below >= grid.type.length || grid.type[below] === MAT.EMPTY) return false;
  const id = grid.type[i];
  return (grid.type[i - 1] === id ? 1 : 0) + (grid.type[i + 1] === id ? 1 : 0) + (grid.type[below] === id ? 1 : 0) + (grid.type[i - grid.width] === id ? 1 : 0) >= 2;
};

/** Gather an armful from the heap at column `to`. */
export function scoop(grid: Grid, b: BodyState, to: number, y: number): void {
  let kind: Loose | undefined;
  let n = 0;
  for (let r = 0; r <= 4 && n < ARMFUL; r++) {
    for (const x of r ? [to - r, to + r] : [to]) {
      for (let cy = y - 8; cy <= y + 9 && n < ARMFUL; cy++) {
        if (!grid.inBounds(x, cy)) continue;
        const k = KIND[grid.type[cy * grid.width + x]];
        if (!k || (kind && k !== kind)) continue;
        kind = k;
        grid.eraseCell(x, cy);
        n++;
      }
    }
  }
  if (kind) b.sack = { kind, n };
}

export function stow(store: Store, b: BodyState): void {
  if (!b.sack) return;
  const stock = (store.stock ??= {});
  stock[b.sack.kind] = (stock[b.sack.kind] ?? 0) + b.sack.n;
  b.sack = undefined;
}

/** Use up one measure; whether there was any. */
export function spend(store: Store, kind: Loose): number {
  if ((store.stock?.[kind] ?? 0) <= 0) return 0;
  store.stock![kind]!--;
  return 1;
}

/** Called every ten ticks: salt goes into the food, and lanterns drink their oil by night. */
export function looseStep(grid: Grid, tick: number, night: boolean): void {
  const store = storeOf(grid);
  if (!store.stock) return;
  if (tick % 1200 === 0 && store.food > 0) spend(store, 'salt');
  if (night && tick % 600 === 0 && !has(store, 'electricity')) spend(store, 'oil');
}

export function drawLoose(c: CanvasRenderingContext2D, grid: Grid, store: Store, people: Entity[], night: boolean, sx: number, sy: number): void {
  c.save();
  c.scale(sx, sy);
  for (const { body: b } of people) {
    if (b?.kind !== 'human') continue;
    if (b.sack) {
      // a sack on the back
      const x = b.pts[2].x - 3.4;
      const y = b.pts[2].y - 6;
      c.fillStyle = '#b08a55';
      c.beginPath();
      c.arc(x, y, 1.9, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = COLOUR[b.sack.kind];
      c.fillRect(x - 0.8, y - 2.4, 1.6, 0.9);
    }
    if (night && (store.stock?.oil ?? 0) > 0 && !has(store, 'electricity') && b.home !== undefined && b.homeY !== undefined && (b.built ?? 0) >= HOUSE_COST) {
      const x = b.home + DOOR_X - 2;
      const y = b.homeY - 9;
      c.fillStyle = '#2b2e36';
      c.fillRect(x - 0.7, y - 1.2, 1.4, 0.5);
      c.fillStyle = '#ffd36a';
      c.fillRect(x - 0.5, y - 0.7, 1, 1.4);
      addLight(x, y, 14, 0.16, '255,190,90');
    }
  }
  c.restore();
}
