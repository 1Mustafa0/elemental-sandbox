import { incline } from './humanDig';
/**
 * Public buildings. Each comes with a step of the village's tree, goes up over a while where
 * there is open ground, and stands behind the people: it is drawn, not made of cells.
 */
import { Entity, MAT } from '../types/sandbox';
import type { Grid } from './grid';
/** The mill's width, repeated here to keep the modules from importing in a circle. */
const MILL_WIDE = 11;
import { undermined } from './humanCollapse';
import type { Store } from './humanTown';
import { foodRoom, has, type TechId } from './techTree';
import { findGrove } from './forestry';
import { canWalk } from './humanGround';

export type WorkKind = 'tent' | 'rack' | 'healer' | 'granary' | 'potter' | 'bakery' | 'market' | 'smithy' | 'school' | 'tower' | 'factory' | 'station' | 'carpentry' | 'lodge' | 'stoneyard' | 'pen' | 'loom' | 'waterwheel' | 'press' | 'glassworks' | 'power';

export interface Work {
  kind: WorkKind;
  x: number;
  floor: number;
  /** 0 just marked out, 1 finished. */
  done: number;
  /** Damage by fire and the like: 0 sound, 1 gutted. Builders put it right. */
  hurt?: number;
}

export const WORKS: Record<WorkKind, { tech: TechId; name: string; ar: string; wide: number; tall: number; does: string }> = {
  tent: { tech: 'fire', name: 'Hide tent', ar: 'خيمة', wide: 12, tall: 11, does: 'البرد أخف في الشتا' },
  rack: { tech: 'baskets', name: 'Drying rack', ar: 'منشر التجفيف', wide: 10, tall: 10, does: 'بيحفظ 6 أكل زيادة' },
  healer: { tech: 'herbs', name: "Healer's hut", ar: 'دار العلاج', wide: 13, tall: 14, does: 'المرضى يخفوا أسرع' },
  granary: { tech: 'farming', name: 'Granary', ar: 'صومعة الغلال', wide: 10, tall: 17, does: 'أكل +10 وقمح +20' },
  potter: { tech: 'pottery', name: 'Pottery', ar: 'ورشة الفخار', wide: 14, tall: 13, does: 'جرار أكبر للمطافي وأكل +6' },
  bakery: { tech: 'oven', name: 'Bakery', ar: 'المخبز', wide: 13, tall: 14, does: 'رغيف زيادة من كل شيلة قمح' },
  market: { tech: 'wheel', name: 'Market', ar: 'السوق', wide: 16, tall: 12, does: 'المخزن يشيل خشب وحجر +20' },
  smithy: { tech: 'copper', name: 'Smithy', ar: 'الحدادة', wide: 15, tall: 14, does: 'أدوات أحسن: حمولة أكبر' },
  school: { tech: 'writing', name: 'Scribe house', ar: 'دار الكتابة', wide: 15, tall: 16, does: 'الأفكار تيجي أسرع' },
  tower: { tech: 'iron', name: 'Watchtower', ar: 'برج المراقبة', wide: 8, tall: 26, does: 'وقت الإنذار الناس تجري أسرع' },
  factory: { tech: 'factory', name: 'Factory', ar: 'المصنع', wide: 20, tall: 22, does: 'حمولة أكبر من الخشب والحجر' },
  pen: { tech: 'herding', name: 'Animal pen', ar: 'الحظيرة', wide: 22, tall: 9, does: 'أكل من الحيوانات' },
  loom: { tech: 'weaving', name: "Weaver's shed", ar: 'بيت النسيج', wide: 11, tall: 11, does: 'هدوم للشتا' },
  waterwheel: { tech: 'waterwheel', name: 'Water wheel', ar: 'الساقية', wide: 13, tall: 13, does: 'رغيف زيادة من كل شيلة قمح' },
  glassworks: { tech: 'glass', name: 'Glassworks', ar: 'ورشة الزجاج', wide: 12, tall: 13, does: 'شبابيك زجاج' },
  press: { tech: 'printing', name: 'Print house', ar: 'المطبعة', wide: 13, tall: 14, does: 'الأفكار تنتشر أسرع' },
  power: { tech: 'generator', name: 'Power station', ar: 'محطة الكهرباء', wide: 18, tall: 20, does: 'كهربا للقرية' },
  // where each trade is based; listed last so that the houses of the common good come first
  station: { tech: 'fire', name: 'Fire station', ar: 'المطافي', wide: 11, tall: 12, does: 'مكان الإطفائيين' },
  carpentry: { tech: 'stonework', name: 'Builders yard', ar: 'ورشة البنّائين', wide: 11, tall: 10, does: 'مكان البنّائين' },
  lodge: { tech: 'stonework', name: 'Woodcutters lodge', ar: 'كوخ الحطّابين', wide: 11, tall: 10, does: 'مكان الحطّابين' },
  stoneyard: { tech: 'stonework', name: 'Stone yard', ar: 'ورشة الحجّارين', wide: 11, tall: 9, does: 'مكان الحجّارين' },
};

/** Village steps to raise one. */
const BUILD_STEPS = 200;

export const standing = (store: Store, kind: WorkKind): boolean => !!store.works?.some((w) => w.kind === kind && w.done >= 1 && (w.hurt ?? 0) < 0.5);

/** A site that wants hands: still going up, or damaged. */
export const wantsWork = (w: Work): boolean => w.done < 1 || (w.hurt ?? 0) > 0;

const MAX_SITES = 3;

/** Whether somebody headed for column `to` is headed for this site. */
export const onSite = (w: Work, to: number | undefined): boolean => to !== undefined && to >= w.x && to < w.x + WORKS[w.kind].wide;

/** Cells before the mine mouth where the engine stands. */
export const ENGINE_ROOM = 15;

/** Whether a public building already stands, or is marked out, anywhere in [from, to). */
export const onWork = (store: Store, from: number, to: number): boolean =>
  // the ground before the mine is kept for its winding engine
  (!!store.mine && to > store.mine.x0 - ENGINE_ROOM && from < store.mine.x0) ||
  !!store.works?.some((w) => from < w.x + WORKS[w.kind].wide + 1 && to > w.x - 1);

/** Flames and worse inside the space a building takes up. */
function harmed(grid: Grid, w: Work): boolean {
  const { wide, tall } = WORKS[w.kind];
  for (let y = Math.max(0, w.floor - tall); y < w.floor; y++) {
    for (let x = Math.max(0, w.x); x < Math.min(grid.width, w.x + wide); x++) {
      const id = grid.type[y * grid.width + x];
      if (id === MAT.FIRE || id === MAT.BLUE_FIRE || id === MAT.LAVA || id === MAT.ACID) return true;
    }
  }
  return false;
}

/** Ground already spoken for, as [from, to). */
function taken(store: Store, people: Entity[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const e of people) {
    const b = e.body!;
    if (b.home !== undefined) out.push([b.home - 2, b.home + 19]);
    if (b.hallX !== undefined) out.push([b.hallX - 2, b.hallX + 14]);
    if (b.wellX !== undefined) out.push([b.wellX - 1, b.wellX + 7]);
  }
  for (const v of store.vacant ?? []) out.push([v.x - 2, v.x + 19]);
  if (store.field) out.push([store.field.x - 2, store.field.x + store.field.wide + 2]);
  if (store.mill) out.push([store.mill.x - 3, store.mill.x + MILL_WIDE + 3]);
  if (store.hearth) out.push([store.hearth.x - 4, store.hearth.x + 4]);
  for (const g of store.graves ?? []) out.push([g.x - 2, g.x + 3]);
  if (store.cemetery) out.push([store.cemetery.x - 2, store.cemetery.x + store.cemetery.wide + 2]);
  if (store.grove) out.push([store.grove.x - 2, store.grove.x + store.grove.wide + 2]);
  return out;
}

/** Once tree farming is known, ground is set apart for it and the old stumps are let die. */
export function claimGrove(store: Store, grid: Grid, people: Entity[]): void {
  if (store.grove || !has(store, 'forestry') || !people.length) return;
  // the land is searched now and then, not every half second
  if ((store.groveBeat = ((store.groveBeat ?? 0) + 1) % 40) !== 1) return;
  const busy = taken(store, people);
  for (const w of store.works ?? []) busy.push([w.x - 2, w.x + WORKS[w.kind].wide + 2]);
  if (store.mine) busy.push([store.mine.x0 - 14, store.mine.x1 + 2]);
  for (const o of store.bores ?? []) busy.push([Math.min(o.x, o.x + o.dir * o.floors.length) - 8, Math.max(o.x, o.x + o.dir * o.floors.length) + 8]);
  for (const [from, to] of store.ponds ?? []) busy.push([from - 2, to + 2]);
  const at = people.map((e) => e.body!.home ?? Math.round(e.body!.pts[2].x));
  const centre = Math.round(at.reduce((n, v) => n + v, 0) / at.length);
  const floor = Math.round(people.reduce((n, e) => n + e.body!.pts[2].y + 6, 0) / people.length);
  const walker = people.find((e) => e.body!.size === undefined) ?? people[0];
  const from = Math.round(walker.body!.pts[2].x);
  const y = Math.round(walker.body!.pts[2].y);
  store.grove = findGrove(grid, busy, centre, floor, (to) => canWalk(grid, from, to, y));
  if (store.grove) store.stumps = [];
}

/** Open, level, solid ground of this width, nearest the middle of the village. */
function plot(grid: Grid, busy: Array<[number, number]>, centre: number, floor: number, wide: number, tall: number): number {
  const clear = (x: number): boolean => {
    if (x < 1 || x + wide >= grid.width - 1 || busy.some(([a, b]) => x < b && x + wide > a)) return false;
    for (let cx = x; cx < x + wide; cx++) {
      const ground = grid.type[floor * grid.width + cx];
      if (ground !== MAT.SOIL && ground !== MAT.WET_SOIL && ground !== MAT.STONE) return false;
      for (let y = floor - tall; y < floor; y++) {
        const id = grid.type[y * grid.width + cx];
        if (id !== MAT.EMPTY && id !== MAT.GRASS && id !== MAT.FLOWER && id !== MAT.SEED) return false;
      }
    }
    return true;
  };
  for (let r = 0; r < grid.width; r++) {
    for (const x of [centre - r, centre + r]) if (clear(x)) return x;
  }
  return -1;
}

export function worksStep(store: Store, grid: Grid, people: Entity[]): void {
  const homed = people.filter((e) => e.body!.home !== undefined && e.body!.homeY !== undefined);
  if (homed.length === 0) return;
  const floor = homed[0].body!.homeY!;
  if (floor < 30 || floor >= grid.height) return;
  const busy = taken(store, people);
  // a home raised on the same ground has the better claim
  const homes = busy.length ? people.filter((e) => e.body!.home !== undefined).map((e) => e.body!.home!) : [];
  // nothing is put up where the mine is going to be cut
  const cut = incline(grid);
  if (cut) busy.push([store.mine!.x0 - ENGINE_ROOM, cut.x + cut.long + 2]);
  const works = (store.works ??= []).filter((w) => !(cut && w.x + WORKS[w.kind].wide > cut.x - 2 && w.x < cut.x + cut.long) && !undermined(grid, w.x, w.floor, WORKS[w.kind].wide) && !homes.some((h) => w.x < h + 17 && w.x + WORKS[w.kind].wide > h));
  // hides over poles are for people without a roof: once everyone has a house it comes down
  if (store.roofed) store.tentDown = true;
  store.works = store.tentDown ? works.filter((w) => w.kind !== 'tent') : works;
  for (const w of store.works) if (w.done >= 1 && harmed(grid, w)) w.hurt = Math.min(1, (w.hurt ?? 0) + 0.12);
  // each goes up, or is mended, only while somebody is on that site working at it: more hands,
  // sooner done
  const open = store.works.filter(wantsWork);
  for (const site of open) {
    const hands = people.filter((e) => e.body!.goal === 'raise' && e.body!.act === 'work' && onSite(site, e.body!.to)).length;
    if (site.done < 1) site.done = Math.min(1, site.done + hands / BUILD_STEPS);
    else site.hurt = Math.max(0, site.hurt! - (hands * 2) / BUILD_STEPS) || undefined;
  }
  // milk and eggs, now and then, while there is room to keep them
  if (standing(store, 'pen') && (store.herdBeat = ((store.herdBeat ?? 0) + 1) % 120) === 0 && store.food < foodRoom(store, 40)) store.food++;
  // as many sites at once as there are builders to stand on them
  const builders = people.filter((e) => e.body!.alive && e.body!.size === undefined && e.body!.job === 'builder').length;
  if (open.length >= Math.max(1, Math.min(MAX_SITES, builders))) return;
  const centre = Math.round(homed.reduce((n, e) => n + e.body!.home!, 0) / homed.length);
  for (const w of store.works) busy.push([w.x - 1, w.x + WORKS[w.kind].wide + 1]);
  for (const kind of Object.keys(WORKS) as WorkKind[]) {
    const spec = WORKS[kind];
    if (!has(store, spec.tech) || works.some((w) => w.kind === kind) || (kind === 'tent' && store.tentDown)) continue;
    // each on ground of its own: where there is none left, it waits
    const x = plot(grid, busy, centre, floor, spec.wide, spec.tall);
    if (x >= 0) {
      store.works.push({ kind, x, floor, done: 0 });
      return;
    }
  }
}
