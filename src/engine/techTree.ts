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
  | 'copper' | 'iron' | 'ironplough' | 'steel' | 'bronze' | 'writing' | 'mining' | 'forestry' | 'paving' | 'steam' | 'railway' | 'factory' | 'electricity' | 'drill' | 'medicine' | 'tractor'
  | 'herding' | 'weaving' | 'irrigation' | 'waterwheel' | 'paper' | 'printing' | 'glass' | 'generator' | 'engine' | 'pump';

export type Age = 'Paleolithic' | 'Mesolithic' | 'Neolithic' | 'Copper age' | 'Bronze age' | 'Iron age' | 'Medieval age' | 'Steam age' | 'Electric age';
export const AGES: Age[] = ['Paleolithic', 'Mesolithic', 'Neolithic', 'Copper age', 'Bronze age', 'Iron age', 'Medieval age', 'Steam age', 'Electric age'];

/** The real ages: what each is called in Arabic, why, roughly when, and the step that opens it. */
export const AGE_INFO: Record<Age, { ar: string; why: string; when: string; opens?: TechId }> = {
  Paleolithic: { ar: 'العصر الحجري القديم', why: 'من اليونانية: «قديم» و«حجر». أدواته حجر مكسّر، وأول اكتشافاته الأدوات الحجرية ثم التحكم في النار.', when: 'من حوالي 3.3 مليون سنة' },
  Mesolithic: { ar: 'العصر الحجري الوسيط', why: '«الحجر الأوسط»: مرحلة انتقال، صيد وجمع بأدوات أدق.', when: 'من حوالي 10,000 ق.م', opens: 'baskets' },
  Neolithic: { ar: 'العصر الحجري الحديث', why: '«الحجر الجديد»: بدأت الزراعة والاستقرار، وبعدها الفخار.', when: 'من حوالي 10,000 ق.م في الشرق الأدنى', opens: 'farming' },
  'Copper age': { ar: 'العصر النحاسي', why: 'اسمه من أول معدن اتصهر، النحاس، مع استمرار أدوات الحجر.', when: 'من حوالي 5000 ق.م', opens: 'copper' },
  'Bronze age': { ar: 'العصر البرونزي', why: 'سُمّي على البرونز، سبيكة نحاس أصلب (أولها بالزرنيخ ثم بالقصدير). وظهرت فيه الكتابة.', when: 'من حوالي 3300 ق.م', opens: 'bronze' },
  'Iron age': { ar: 'العصر الحديدي', why: 'سُمّي على الحديد لما بقى هو معدن الأدوات والسلاح.', when: 'من حوالي 1200 ق.م', opens: 'iron' },
  'Medieval age': { ar: 'العصور الوسطى', why: 'بين العصر القديم والحديث: قوة المية بقت تشتغل للإنسان، وانتشر الورق والزجاج وبعدها المطبعة.', when: 'من حوالي 500 إلى 1500 م', opens: 'waterwheel' },
  'Steam age': { ar: 'العصر البخاري', why: 'المحرك البخاري حوّل حرارة الفحم لحركة، فشغّل المضخات والمصانع والقطارات.', when: 'من القرن 18 الميلادي', opens: 'steam' },
  'Electric age': { ar: 'عصر الكهرباء', why: 'الكهرباء نقلت القوة بالسلك لأي مكان: نور بالليل، وحفارات، وطب حديث.', when: 'من أواخر القرن 19', opens: 'electricity' },
};

export interface Tech {
  ar: string;
  id: TechId;
  age: Age;
  name: string;
  needs: TechId[];
  cost: Partial<Record<Raw, number>>;
  gives: string;
}

/** Listed in the order a village takes them up when nothing presses. */
export const TREE: Tech[] = [
  { id: 'stonework', ar: 'أدوات حجرية', age: 'Paleolithic', name: 'Stone tools', needs: [], cost: { wood: 4 }, gives: 'more cut in each trip' },
  { id: 'fire', ar: 'حفظ النار', age: 'Paleolithic', name: 'Fire keeping', needs: ['stonework'], cost: { wood: 4 }, gives: 'the cold bites slower' },
  { id: 'baskets', ar: 'السلال', age: 'Mesolithic', name: 'Baskets', needs: ['fire'], cost: { wood: 4 }, gives: 'less grain dropped at harvest' },
  { id: 'herbs', ar: 'التداوي بالأعشاب', age: 'Mesolithic', name: 'Herbal medicine', needs: ['fire'], cost: { wood: 4 }, gives: 'the sick mend faster' },
  { id: 'farming', ar: 'الزراعة', age: 'Neolithic', name: 'Farming', needs: ['baskets'], cost: { wood: 4 }, gives: 'fields, a mill and bread' },
  { id: 'pottery', ar: 'الفخار', age: 'Neolithic', name: 'Pottery', needs: ['farming'], cost: { clay: 4, wood: 2 }, gives: 'jars keep more bread' },
  { id: 'oven', ar: 'فرن الخبز', age: 'Neolithic', name: 'Bread oven', needs: ['pottery'], cost: { clay: 4, stone: 4 }, gives: 'more bread from each sack' },
  { id: 'herding', ar: 'تربية الحيوانات', age: 'Neolithic', name: 'Herding', needs: ['farming'], cost: { wood: 6 }, gives: 'a pen of animals that add to the food' },
  { id: 'weaving', ar: 'الغزل والنسيج', age: 'Neolithic', name: 'Spinning and weaving', needs: ['farming'], cost: { wood: 5 }, gives: 'warm clothes against the winter' },
  { id: 'irrigation', ar: 'الري', age: 'Neolithic', name: 'Irrigation', needs: ['farming'], cost: { clay: 3, wood: 3 }, gives: 'a water channel by the field: more grain' },
  { id: 'mining', ar: 'التعدين والتنقيب', age: 'Neolithic', name: 'Mining and prospecting', needs: ['farming'], cost: { wood: 6 }, gives: 'ore is searched for and dug' },
  { id: 'charcoal', ar: 'الفحم النباتي', age: 'Copper age', name: 'Charcoal', needs: ['pottery'], cost: { wood: 10 }, gives: 'wood baked into hotter fuel' },
  { id: 'kiln', ar: 'قمينة الحرق', age: 'Copper age', name: 'Kiln', needs: ['pottery'], cost: { clay: 8, wood: 4 }, gives: 'heat enough for metal' },
  { id: 'bricks', ar: 'الطوب المحروق', age: 'Copper age', name: 'Fired bricks', needs: ['kiln'], cost: { clay: 6 }, gives: 'brick hearths hold the warmth' },
  { id: 'copper', ar: 'صهر النحاس', age: 'Copper age', name: 'Copper smelting', needs: ['kiln', 'charcoal', 'mining'], cost: { copper: 6, coal: 4 }, gives: 'copper tools: bigger loads' },
  { id: 'wheel', ar: 'العجلة', age: 'Copper age', name: 'Wheel', needs: ['pottery'], cost: { wood: 10 }, gives: 'carts carry more' },
  { id: 'paving', ar: 'رصف الطرق', age: 'Copper age', name: 'Paved roads', needs: ['wheel'], cost: { stone: 6 }, gives: 'builders cobble the street' },
  { id: 'plough', ar: 'المحراث', age: 'Copper age', name: 'Plough', needs: ['farming', 'wheel'], cost: { wood: 8, stone: 2 }, gives: 'deeper furrows, more grain' },
  { id: 'props', ar: 'دعامات المنجم', age: 'Copper age', name: 'Mine props', needs: ['mining'], cost: { wood: 8, stone: 4 }, gives: 'safer digging, more ore' },
  { id: 'bronze', ar: 'صب البرونز', age: 'Bronze age', name: 'Bronze casting', needs: ['copper'], cost: { copper: 4, coal: 4 }, gives: 'harder tools: bigger loads' },
  { id: 'writing', ar: 'الكتابة', age: 'Bronze age', name: 'Writing', needs: ['pottery'], cost: { clay: 4 }, gives: 'ideas come twice as fast' },
  { id: 'iron', ar: 'صهر الحديد', age: 'Iron age', name: 'Iron smelting', needs: ['bronze'], cost: { iron: 8, coal: 6 }, gives: 'iron tools: faster work' },
  { id: 'forestry', ar: 'مزارع الأشجار', age: 'Iron age', name: 'Tree farming', needs: ['iron'], cost: { wood: 8 }, gives: 'wild trees are cleared; timber is grown on a farm' },
  { id: 'ironplough', ar: 'المحراث الحديدي', age: 'Iron age', name: 'Iron plough', needs: ['iron', 'plough'], cost: { iron: 4, wood: 4 }, gives: 'the richest harvests' },
  { id: 'steel', ar: 'الفولاذ', age: 'Iron age', name: 'Steel', needs: ['iron'], cost: { iron: 6, coal: 8 }, gives: 'the strongest tools' },
  { id: 'waterwheel', ar: 'الساقية', age: 'Medieval age', name: 'Water wheel', needs: ['iron'], cost: { wood: 10, stone: 6 }, gives: 'water does the turning: more bread from each sack' },
  { id: 'paper', ar: 'الورق', age: 'Medieval age', name: 'Paper', needs: ['writing', 'iron'], cost: { wood: 8 }, gives: 'ideas come faster' },
  { id: 'glass', ar: 'الزجاج', age: 'Medieval age', name: 'Glass', needs: ['kiln', 'iron'], cost: { stone: 6, coal: 4 }, gives: 'glass windows: homes warm people sooner' },
  { id: 'printing', ar: 'المطبعة', age: 'Medieval age', name: 'Printing press', needs: ['paper'], cost: { wood: 8, iron: 2 }, gives: 'ideas spread much faster' },
  { id: 'steam', ar: 'المحرك البخاري', age: 'Steam age', name: 'Steam engine', needs: ['steel', 'printing', 'glass'], cost: { iron: 8, coal: 10 }, gives: 'an engine at the mine: far bigger baskets' },
  { id: 'railway', ar: 'القطار البخاري', age: 'Steam age', name: 'Steam railway', needs: ['steam', 'wheel'], cost: { iron: 8, coal: 6 }, gives: 'a train hauls the ore to the store' },
  { id: 'factory', ar: 'المصنع', age: 'Steam age', name: 'Factory', needs: ['steam', 'bricks'], cost: { clay: 8, coal: 6 }, gives: 'machine-made tools: bigger loads of wood and stone' },
  { id: 'generator', ar: 'المولّد الكهربي', age: 'Steam age', name: 'Electric generator', needs: ['factory'], cost: { copper: 6, iron: 4 }, gives: 'a power station that makes current' },
  { id: 'electricity', ar: 'الكهرباء', age: 'Electric age', name: 'Electricity', needs: ['generator'], cost: { copper: 10, coal: 8 }, gives: 'street lamps; people tire more slowly' },
  { id: 'pump', ar: 'مضخة المية', age: 'Electric age', name: 'Water pump', needs: ['electricity'], cost: { iron: 4, copper: 4 }, gives: 'piped water: a tap at every house and sprinklers in the field' },
  { id: 'drill', ar: 'الحفّار الآلي', age: 'Electric age', name: 'Power drill', needs: ['electricity'], cost: { iron: 8, copper: 4 }, gives: 'far faster digging' },
  { id: 'medicine', ar: 'الطب الحديث', age: 'Electric age', name: 'Modern medicine', needs: ['electricity', 'writing'], cost: { clay: 6, copper: 4 }, gives: 'the sick mend faster; longer lives' },
  { id: 'engine', ar: 'محرك الاحتراق', age: 'Electric age', name: 'Combustion engine', needs: ['electricity'], cost: { iron: 6, coal: 4 }, gives: 'engines small enough to drive a wagon' },
  { id: 'tractor', ar: 'الجرّار الزراعي', age: 'Electric age', name: 'Tractor', needs: ['engine'], cost: { iron: 8, coal: 6 }, gives: 'bigger sheaves at harvest' },
];

/** One line of the village's book: what came into the store, or what a new skill used up. */
export interface Entry { day: number; raw: Raw; n: number; on?: string }
const BOOK_LINES = 40;

/** Writes a movement in the book (n above 0 came in, below 0 went out) and keeps the totals. */
export function record(store: Store, raw: Raw, n: number, on?: string): void {
  const day = Math.floor((store.now ?? 0) / 14400) + 1;
  const sums = n > 0 ? (store.gathered ??= {}) : (store.spent ??= {});
  sums[raw] = (sums[raw] ?? 0) + Math.abs(n);
  const book = (store.book ??= []);
  const last = book[book.length - 1];
  // several loads of the same thing on one day make one line
  if (last && last.day === day && last.raw === raw && last.on === on && last.n > 0 === n > 0) last.n += n;
  else book.push({ day, raw, n, on });
  if (book.length > BOOK_LINES) book.splice(0, book.length - BOOK_LINES);
}

export const has = (store: Store, id: TechId): boolean => !!store.tech?.includes(id);
/** How many of these steps are known; each adds its own share to a job. */
export const known = (store: Store, ...ids: TechId[]): number => ids.filter((id) => has(store, id)).length;
export const openSteps = (store: Store): Tech[] => open(store);
/** Side branches: worth having, but no age waits on them. */
const SIDE_BRANCHES: ReadonlySet<TechId> = new Set(['herbs', 'oven', 'paving', 'plough', 'props', 'bricks', 'ironplough', 'forestry', 'herding', 'weaving', 'irrigation']);
/** Taken up from what is left over: nobody goes digging for them while a main step is open. */
const LEFTOVER: ReadonlySet<TechId> = new Set(['herding', 'weaving', 'irrigation']);
/** The step that opens a new age waits until the ages before it are finished. */
const ready = (store: Store, t: Tech): boolean =>
  !Object.values(AGE_INFO).some((a) => a.opens === t.id) ||
  TREE.every((o) => AGES.indexOf(o.age) >= AGES.indexOf(t.age) || SIDE_BRANCHES.has(o.id) || has(store, o.id));
const open = (store: Store): Tech[] => TREE.filter((t) => !has(store, t.id) && t.needs.every((n) => has(store, n)) && ready(store, t));
export const short = (store: Store, t: Tech, raw: Raw): number => Math.max(0, (t.cost[raw] ?? 0) - (store.mats?.[raw] ?? 0));

/**
 * What to work towards: of the steps now open, those whose materials the land can supply, led by
 * whatever answers the village's present trouble.
 */
export function nextTech(store: Store, season: string, available: (raw: Raw) => boolean): Tech | undefined {
  const can = open(store).filter((t) => RAWS.every((r) => !short(store, t, r) || available(r)));
  const first: TechId[] = [];
  if (store.need === 'food' || store.need === 'mill') first.push('stonework', 'fire', 'baskets', 'farming', 'pottery');
  if (season === 'Autumn' || season === 'Winter') first.push('fire', 'charcoal');
  return can.find((t) => first.includes(t.id)) ?? can.find((t) => !LEFTOVER.has(t.id)) ?? can[0];
}

/** Pay for every step that is now affordable; returns the ones just learned. */
export function learn(store: Store): Tech[] {
  const done: Tech[] = [];
  for (const t of open(store)) {
    if (RAWS.some((r) => short(store, t, r) > 0)) continue;
    for (const r of RAWS) {
      if (!t.cost[r]) continue;
      store.mats![r] = (store.mats![r] ?? 0) - t.cost[r]!;
      record(store, r, -t.cost[r]!, t.ar);
    }
    (store.tech ??= []).push(t.id);
    done.push(t);
  }
  return done;
}

/** The age the village has reached. */
export const ageOf = (store: Store): Age =>
  [...AGES].reverse().find((a) => !AGE_INFO[a].opens || has(store, AGE_INFO[a].opens!))!;

/** 0 before metal, 1 copper, 2 iron. */
export const metalAge = (store: Store): 0 | 1 | 2 => (has(store, 'iron') ? 2 : has(store, 'copper') ? 1 : 0);
export const foodRoom = (store: Store, base: number): number => base + (has(store, 'pottery') ? 15 : 0) + (built(store, 'granary') ? 10 : 0) + (built(store, 'rack') ? 6 : 0) + (built(store, 'potter') ? 6 : 0) + ((store.stock?.salt ?? 0) > 0 ? 10 : 0);
/** Whether a public building is finished and in use. */
export const built = (store: Store, kind: string): boolean => !!store.works?.some((w) => w.kind === kind && w.done >= 1 && (w.hurt ?? 0) < 0.5);

/** Seams that are dug out of the ground; wood and stone are found by the ordinary rules. */
export const SEAM: Partial<Record<Raw, number>> = { clay: MAT.CLAY, coal: MAT.COAL, copper: MAT.COPPER_ORE, iron: MAT.IRON_ORE };
export const isSeam = (raw: Raw) => (grid: Grid, i: number): boolean => grid.type[i] === SEAM[raw];
