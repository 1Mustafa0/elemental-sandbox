/** Carrying out the goals of digging, levelling and hauling. */
import { MAT } from '../types/sandbox';
import { type Outcome, type Task, practise, workBeat } from './humanBasics';
import { type Raw, isSeam, known, record } from './techTree';
import { boreFor, boreStand, boreStroke, gradeStroke } from './settle';
import { deposit, isWild } from './frontier';
import { canRig, cartStand, cartTake, layRail, railSite, rigStroke } from './mineCart';
import { face, incline, openVein, porterLoad, strike, strikeVein } from './humanDig';
import { fellTree, inColumn, isEarth, isRock, isTimber, open } from './humanGround';
import { grading, oresWanted } from './humanDecide';
import { storeOf } from './humanTown';
import { woodLoad } from './humanTools';

export function miningGoals(task: Task): Outcome | undefined {
  const { b, grid, rng, people, x, y, p, beat, goal } = task;
  if (goal === 'drop') {
    const store = storeOf(grid);
    if (b.haul) (store.pile ??= {})[b.haul.kind] = (store.pile[b.haul.kind] ?? 0) + b.haul.n;
    b.haul = undefined;
    b.mined = undefined;
    b.goal = undefined;
    return 'stay';
  }
  if (goal === 'load') {
    const store = storeOf(grid);
    // the cart may be away at the mouth: wait by the rails for it to come back
    if (!b.haul || cartStand(grid, store) === undefined) b.goal = undefined;
    else if (cartTake(grid, store, -1, { [b.haul.kind]: b.haul.n })) {
      b.haul = undefined;
      b.mined = undefined;
      b.goal = undefined;
    }
    return 'stay';
  }
  if (goal === 'cart') {
    const pile = (storeOf(grid).pile ??= {});
    let room = porterLoad(!!b.cart);
    const load: Partial<Record<string, number>> = {};
    for (const raw of Object.keys(pile)) {
      const n = Math.min(room, pile[raw]!);
      if (n <= 0) continue;
      load[raw] = n;
      pile[raw]! -= n;
      room -= n;
    }
    if (Object.keys(load).length) b.cargo = load;
    b.goal = undefined;
    return 'stay';
  }
  if (goal === 'climb') {
    b.goal = undefined;
    return 'stay';
  }
  if (goal === 'rig') {
    const store = storeOf(grid);
    b.act = 'work';
    if (!canRig(store)) b.goal = undefined;
    else if (beat % workBeat(b, 'craft', 16) === 0) {
      practise(b, 'craft', 0.2);
      if (rigStroke(store)) b.goal = undefined;
    }
    return 'stay';
  }
  if (goal === 'lay') {
    const store = storeOf(grid);
    b.act = 'work';
    if ((store.mats?.wood ?? 0) < 1 || !railSite(grid, store)) b.goal = undefined;
    else if (beat % workBeat(b, 'craft', 48) === 0) {
      practise(b, 'craft', 0.2);
      layRail(grid, store);
      b.goal = undefined;
    }
    return 'stay';
  }
  if (goal === 'tunnel') {
    let k = face(grid);
    const vein = k < 0 ? openVein(grid) : undefined;
    if (vein) k = vein.k;
    // the face has moved on, or there is nothing left to cut
    if (k < 0 || Math.abs(incline(grid)!.x + k - 2 - x) > 5) {
      b.goal = undefined;
      return 'stay';
    }
    b.act = 'work';
    if (beat % workBeat(b, 'craft', 16) === 0) {
      practise(b, 'craft', 0.1);
      if (vein ? strikeVein(grid, b, vein) : strike(grid, rng, b, k)) {
        // with a cart waiting the basket goes in it and the digging goes on
        if (b.haul && cartTake(grid, storeOf(grid), -1, { [b.haul.kind]: b.haul.n })) {
          b.haul = undefined;
          b.mined = undefined;
        } else b.goal = undefined;
      }
    }
    return 'stay';
  }
  if (goal === 'grade') {
    const store = storeOf(grid);
    const plan = grading(grid, store, people, x, y);
    if (!plan) {
      b.goal = undefined;
      return 'stay';
    }
    b.act = 'work';
    if (beat % workBeat(b, 'craft', 8) === 0 && !gradeStroke(grid, rng, b.to, plan.ground, plan.keep)) b.goal = undefined;
    return 'stay';
  }
  if (goal === 'bore') {
    const store = storeOf(grid);
    const want = oresWanted(store);
    const at = boreFor(grid, store, x, y, want);
    let done = !at || Math.abs(boreStand(at.bore, at.k) - x) > 8;
    if (!done) {
      b.act = 'work';
      if (beat % workBeat(b, 'craft', 12) === 0) {
        practise(b, 'craft', 0.1);
        done = boreStroke(grid, rng, store, at!.bore, b, want);
        if (!done) b.to = boreStand(at!.bore, at!.bore.floors.length);
      }
    }
    if (done || b.night || (b.thirst ?? 0) > 60 || (b.hunger ?? 0) > 65) {
      // the basket is made up: ore for the most part, and the good stone off the face with it
      const load = b.load ?? {};
      const cargo: Partial<Record<string, number>> = {};
      for (const [raw, cells] of Object.entries(load)) {
        const n = raw === 'stone' ? Math.min(10, Math.ceil(cells! / 16)) : Math.ceil(cells! / 4);
        if (n > 0) cargo[raw] = n;
      }
      // only full, and nothing calling them home: tip it into the cart and carry on
      const fit = !!at && !b.night && (b.thirst ?? 0) <= 60 && (b.hunger ?? 0) <= 65;
      if (fit && Object.keys(cargo).length && cartTake(grid, store, store.bores!.indexOf(at!.bore), cargo)) {
        b.load = undefined;
        return 'stay';
      }
      const main = Object.keys(cargo).filter((r) => r !== 'stone').sort((p, q) => cargo[q]! - cargo[p]!)[0] ?? (cargo.stone ? 'stone' : undefined);
      if (main) {
        b.haul = { kind: main, n: cargo[main]! };
        delete cargo[main];
        b.cargo = Object.keys(cargo).length ? cargo : undefined;
      }
      b.load = undefined;
      b.goal = undefined;
    }
    return 'stay';
  }
  if (goal === 'mine') {
    const raw = (b.seeking ?? 'wood') as Raw;
    const want = raw === 'wood' ? isTimber : open(raw === 'stone' ? isRock : isSeam(raw));
    const pile = storeOf(grid);
    if (raw === 'wood' && (pile.logs ?? 0) >= 2 && Math.abs(x - (pile.logAt ?? -99)) <= 6 && Math.abs(b.to - (pile.logAt ?? -99)) <= 8) {
      // cut timber is shouldered and carried to the camp
      const n = Math.min(pile.logs!, 2 + (b.metal ?? 0) + 3 * known(pile, 'wheel'));
      pile.logs! -= n;
      b.haul = { kind: 'wood', n };
      b.goal = undefined;
      return 'stay';
    }
    let i = -1;
    for (let r = 0; r <= 5 && i < 0; r++) {
      i = inColumn(grid, b.to + r, y, want);
      if (i < 0) i = inColumn(grid, b.to - r, y, want);
    }
    if (i < 0 && raw !== 'wood' && isWild(pile)) i = deposit(grid, b.to, y, want);
    // earth for clay is a basketful off the top: the ground is left whole
    let scoop = false;
    if (i < 0 && raw === 'clay' && isWild(pile)) {
      i = inColumn(grid, b.to, y, isEarth);
      scoop = i >= 0;
    }
    if (i >= 0) {
      const cx = i % grid.width;
      const cy = (i / grid.width) | 0;
      // the whole tree comes down: what does not go in this load is cut and waiting for later
      if (grid.type[i] === MAT.TREE) {
        const lengths = fellTree(grid, rng, i) - 1;
        const store = storeOf(grid);
        if (!store.logs) store.logAt = cx;
        store.logs = (store.logs ?? 0) + lengths * woodLoad(b);
      }
      else if (!scoop) {
        grid.eraseCell(cx, cy);
        grid.wakeCell(cx, cy);
      }
      const seam = raw !== 'wood' && raw !== 'stone';
      b.haul = { kind: raw, n: 2 + (b.metal ?? 0) + 3 * known(storeOf(grid), 'wheel') + (seam ? known(storeOf(grid), 'props') : 0) };
      practise(b, 'craft', 0.3);
    }
    b.goal = undefined;
    return 'stay';
  }
  if (goal === 'haul') {
    const store = storeOf(grid);
    if (b.haul) {
      (store.mats ??= {})[b.haul.kind] = (store.mats[b.haul.kind] ?? 0) + b.haul.n;
      record(store, b.haul.kind as Raw, b.haul.n);
    }
    for (const [raw, n] of Object.entries(b.cargo ?? {})) {
      (store.mats ??= {})[raw] = (store.mats[raw] ?? 0) + n!;
      record(store, raw as Raw, n!);
    }
    b.cargo = undefined;
    b.haul = undefined;
    b.goal = undefined;
    return 'stay';
  }
}
