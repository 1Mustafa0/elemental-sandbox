/** The mine cart: built by a miner once iron is known, it runs what is dug out to the mouth. */
import type { Grid } from './grid';
import { depthAt, face, incline } from './humanDig';
import { type Raw, has, record } from './techTree';
import type { Store } from './humanTown';

/** What the wheels and axles cost. */
export const CART_COST = { iron: 2, wood: 4 } as const;
const SPEED = 0.45;

export interface MineCart {
  /** The gallery it runs in, or -1 for the village mine. */
  bore: number;
  /** How far along the track from the mouth. */
  d: number;
  state: 'wait' | 'out' | 'back';
  load: Partial<Record<string, number>>;
}

export const cartReady = (store: Store): boolean => (store.rig ?? 0) >= 1;

export const canRig = (store: Store): boolean =>
  has(store, 'iron') && !cartReady(store) && (Object.keys(CART_COST) as Array<keyof typeof CART_COST>).every((r) => (store.mats?.[r] ?? 0) >= CART_COST[r]);

export function rigStroke(store: Store): boolean {
  store.rig = Math.min(1, (store.rig ?? 0) + 0.08);
  if (store.rig < 1) return false;
  for (const raw of Object.keys(CART_COST) as Array<keyof typeof CART_COST>) {
    const n = Math.min(CART_COST[raw], store.mats?.[raw] ?? 0);
    if (n <= 0) continue;
    store.mats![raw] = store.mats![raw]! - n;
    record(store, raw as Raw, -n, 'عربة المنجم');
  }
  return true;
}

/** Where the track runs: its far end, and the floor under any point of it. */
export function track(grid: Grid, store: Store, bore: number): { end: number; at: (d: number) => { x: number; floor: number } } | undefined {
  if (bore >= 0) {
    const b = store.bores?.[bore];
    if (!b?.floors.length) return undefined;
    const end = Math.max(0, b.floors.length - 3);
    return { end, at: (d) => ({ x: b.x + b.dir * d, floor: b.floors[Math.round(d)] ?? b.base }) };
  }
  const cut = incline(grid);
  if (!cut || !store.mine) return undefined;
  const from = store.mine.x0 + 3;
  const k = face(grid);
  const end = cut.x - from + Math.max(0, (k < 0 ? cut.long : k) - 4);
  return { end, at: (d) => ({ x: from + d, floor: cut.floor + (from + d >= cut.x ? depthAt(Math.round(from + d - cut.x)) : 0) }) };
}

/** A miner tips a basket into the cart, if it is standing at the face to take it. */
export function cartTake(grid: Grid, store: Store, bore: number, load: Partial<Record<string, number>>): boolean {
  if (!cartReady(store)) return false;
  const line = track(grid, store, bore);
  if (!line) return false;
  let cart = (store.carts ??= []).find((c) => c.bore === bore);
  if (!cart) store.carts.push((cart = { bore, d: line.end, state: 'wait', load: {} }));
  if (cart.state !== 'wait') return false;
  for (const [raw, n] of Object.entries(load)) cart.load[raw] = (cart.load[raw] ?? 0) + n!;
  cart.state = 'out';
  return true;
}

export function cartStep(grid: Grid, store: Store): void {
  for (const cart of store.carts ?? []) {
    const line = track(grid, store, cart.bore);
    if (!line) continue;
    if (cart.state === 'out') {
      cart.d = Math.max(0, cart.d - SPEED);
      if (cart.d > 0) continue;
      // tipped out: onto the heap at the village mine, or straight into stock from a gallery
      for (const [raw, n] of Object.entries(cart.load)) {
        if (cart.bore < 0) (store.pile ??= {})[raw] = (store.pile[raw] ?? 0) + n!;
        else {
          (store.mats ??= {})[raw] = (store.mats[raw] ?? 0) + n!;
          record(store, raw as Raw, n!);
        }
      }
      cart.load = {};
      cart.state = 'back';
    } else {
      cart.d = cart.d < line.end ? Math.min(line.end, cart.d + SPEED) : line.end;
      if (cart.d >= line.end) cart.state = 'wait';
    }
  }
}

const LUMP: Partial<Record<string, string>> = { stone: '#9a96a0', coal: '#33333b', iron: '#b0684f', copper: '#d98a4a', tin: '#b9c4cf', clay: '#c2784e', gold: '#f2c14e' };

export function drawMineCarts(c: CanvasRenderingContext2D, grid: Grid, store: Store, sx: number, sy: number): void {
  if (!(store.rig ?? 0)) return;
  const carts: MineCart[] = [...(store.carts ?? [])];
  if (store.mine && !carts.some((k) => k.bore < 0)) carts.push({ bore: -1, d: 3, state: 'wait', load: {} });
  c.save();
  c.scale(sx, sy);
  const dot = (colour: string, x: number, y: number, r: number) => {
    c.fillStyle = colour;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  };
  for (const cart of carts) {
    const line = track(grid, store, cart.bore);
    if (!line) continue;
    const { x, floor } = line.at(cart.d);
    for (const wx of [x - 1.8, x + 1.8]) {
      dot('#22252c', wx, floor - 0.9, 0.9);
      dot('#b9bec9', wx, floor - 0.9, 0.3);
    }
    // wheels first: the tub goes on when the work is half done
    if ((store.rig ?? 0) < 0.5) continue;
    Object.keys(cart.load).flatMap((raw) => Array<string>(Math.min(4, Math.ceil(cart.load[raw]! / 3))).fill(raw)).slice(0, 8)
      .forEach((raw, i) => dot(LUMP[raw] ?? '#8d8891', x - 2 + (i % 4) * 1.3, floor - 4.8 - (i >> 2), 0.85));
    c.fillStyle = '#5b6070';
    c.beginPath();
    c.moveTo(x - 3.3, floor - 4.6);
    c.lineTo(x + 3.3, floor - 4.6);
    c.lineTo(x + 2.4, floor - 1.6);
    c.lineTo(x - 2.4, floor - 1.6);
    c.fill();
    c.fillStyle = '#8d93a3';
    c.fillRect(x - 3.5, floor - 5, 7, 0.7);
  }
  c.restore();
}
