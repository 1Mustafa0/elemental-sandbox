/**
 * People and other living things. Spiders bite: grown people stamp on them and children run.
 * Termites found at the houses are squashed. Crabs are caught for the pot. Frogs and fireflies
 * are company, and a child will stop to watch them.
 */
import { MAT, type BodyState, type Entity } from '../types/sandbox';
import type { Grid } from './grid';
import { HOUSE_COST, WIDE } from './humanHouse';
import { storeOf } from './humanTown';

const BITE = 6;
const grown = (b: BodyState): boolean => b.size === undefined;
const live = (people: Entity[]) => people.filter((e) => e.body?.kind === 'human' && e.body.alive);

/** The nearest creature of a kind within `reach` columns, on about the same ground. */
export function nearest(all: Entity[], kinds: Entity['kind'][], x: number, y: number, reach: number): Entity | undefined {
  let best: Entity | undefined;
  for (const e of all) {
    if (!kinds.includes(e.kind) || Math.abs(e.y - y) > 18 || Math.abs(e.x - x) > reach) continue;
    if (!best || Math.abs(e.x - x) < Math.abs(best.x - x)) best = e;
  }
  return best;
}

/** Termites at any of the houses. */
function termites(grid: Grid, people: Entity[]): number | undefined {
  for (const { body: b } of people) {
    if (b?.home === undefined || b.homeY === undefined || (b.built ?? 0) < HOUSE_COST) continue;
    for (let y = b.homeY - 18; y <= b.homeY; y++) {
      for (let x = b.home - 6; x <= b.home + WIDE + 6; x++) {
        if (grid.inBounds(x, y) && grid.type[y * grid.width + x] === MAT.TERMITE) return x;
      }
    }
  }
  return undefined;
}

function squash(grid: Grid, x: number, y: number): void {
  for (let dx = -5; dx <= 5; dx++) {
    for (let dy = -8; dy <= 8; dy++) {
      if (grid.inBounds(x + dx, y + dy) && grid.type[(y + dy) * grid.width + x + dx] === MAT.TERMITE) grid.eraseCell(x + dx, y + dy);
    }
  }
}

/** Called every tick, with every entity in the world. */
export function wildlifeStep(grid: Grid, entities: Entity[], tick: number): void {
  const store = storeOf(grid);
  const people = live(entities);
  if (!people.length) return;
  if (tick % 90 === 0) store.pest = termites(grid, people);
  for (const { body: b } of people) {
    if (!b) continue;
    if (b.bitten) b.bitten--;
    if (b.watched! < 0) b.watched!++;
    const x = b.pts[2].x;
    const y = b.pts[2].y;
    // a blow struck this tick (see the 'swat' and 'catch' goals)
    if (b.strike) {
      const kind = b.strike;
      b.strike = undefined;
      const prey = nearest(entities, [kind === 'swat' ? 'spider' : 'crab'], x, y, 9);
      if (prey) {
        entities.splice(entities.indexOf(prey), 1);
        if (kind === 'catch') store.food += 2;
      }
      if (kind === 'swat') squash(grid, Math.round(x), Math.round(y));
      continue;
    }
    if (!b.bitten && nearest(entities, ['spider'], x, y + 2, 4)) {
      b.bitten = 240;
      b.health = Math.max(1, b.health - BITE);
      b.panic = 40;
    }
  }
}
