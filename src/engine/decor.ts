import { ripe } from './forage';
import { BORE_HIGH } from './settle';
import { isNight } from './humanTown';
import { addLight } from './nightDraw';
import { hallBuilt, HALL_ROWS, HALL_WIDE } from './humanPurpose';
import { PART } from './plantShape';
import { depthAt, incline } from './humanDig';
import { undermined } from './humanCollapse';
/**
 * Fine trimmings painted over what the villagers build: frames, shutters, shingles, chimneys,
 * the mill's sails and the farmyard. Drawn only, so the cells underneath stay as built.
 */
import { Entity, MAT } from '../types/sandbox';
import type { Grid } from './grid';
import { brokenRow, HOUSE_COST, houseRow } from './humanLife';
import { MILL_ROWS, MILL_WIDE, millDone, millRow } from './humanFarm';
import { storeOf, type Store } from './humanTown';
import { AGES, ageOf, has, type Age } from './techTree';
import { RENOVATION } from './humanLife';
import { onWork } from './humanWorks';
import { line as rails, trainAt } from './humanRail';

type Ctx = CanvasRenderingContext2D;
const SHUTTERS = ['#3f7d6b', '#35699c', '#9a4a5a', '#7a6a2e'];

/** A rectangle and a line in cell units. */
const box = (c: Ctx, color: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
};
const line = (c: Ctx, color: string, width: number, ...pts: number[]) => {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.stroke();
};
const dot = (c: Ctx, color: string, x: number, y: number, r: number) => {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
};

/** Courses of rounded stones along the foot of a wall. */
function footing(c: Ctx, from: number, to: number, floor: number, rows: number): void {
  for (let r = 0; r < rows; r++) {
    for (let x = from + (r % 2); x < to; x += 2) {
      box(c, (x + r) % 3 ? '#9a96a0' : '#7f7b88', x + 0.08, floor - r - 1 + 0.08, Math.min(1.84, to - x - 0.08), 0.84);
    }
  }
}

function arch(c: Ctx, x: number, floor: number, w: number, tall: number): void {
  c.fillStyle = '#5a3720';
  c.beginPath();
  c.moveTo(x, floor);
  c.lineTo(x, floor - tall + w / 2);
  c.arc(x + w / 2, floor - tall + w / 2, w / 2, Math.PI, 0);
  c.lineTo(x + w, floor);
  c.fill();
  c.strokeStyle = '#d9c39a';
  c.lineWidth = 0.45;
  c.stroke();
  for (let k = 1; k < 4; k++) line(c, '#3f2515', 0.18, x + (w * k) / 4, floor - tall + 1.6, x + (w * k) / 4, floor);
  dot(c, '#f2c14e', x + w - 1, floor - tall * 0.42, 0.35);
  box(c, '#b7b1bd', x - 0.5, floor - 0.6, w + 1, 0.6);
}

/** Roof and wall of each age: straw over hide, mud plaster, brick and tile, stone and slate. */
const LOOKS: Record<Age, { roof: string; wall: string; seam: string }> = {
  Paleolithic: { roof: '#8a6a45', wall: 'rgba(120,82,50,0.35)', seam: 'rgba(50,30,16,0.55)' },
  Mesolithic: { roof: '#c0a054', wall: 'rgba(150,110,60,0.25)', seam: 'rgba(100,76,26,0.55)' },
  Neolithic: { roof: '#cfb15e', wall: 'rgba(214,170,120,0.6)', seam: 'rgba(110,84,30,0.55)' },
  'Copper age': { roof: '#b5603f', wall: 'rgba(226,196,150,0.6)', seam: 'rgba(70,24,16,0.55)' },
  'Bronze age': { roof: '#a8433a', wall: 'rgba(196,112,78,0.6)', seam: 'rgba(60,20,16,0.55)' },
  'Iron age': { roof: '#4f5d78', wall: 'rgba(178,180,192,0.65)', seam: 'rgba(20,26,44,0.55)' },
  'Medieval age': { roof: '#5b3a2e', wall: 'rgba(232,220,196,0.85)', seam: 'rgba(92,58,34,0.6)' },
  'Steam age': { roof: '#3f3d4a', wall: 'rgba(160,72,54,0.82)', seam: 'rgba(200,190,200,0.35)' },
  'Electric age': { roof: '#2f4a52', wall: 'rgba(214,208,196,0.82)', seam: 'rgba(60,80,90,0.35)' },
};

/** Floors a house of each age stands: one, and a broad two of stone once there is bronze. */
export const storeys = (age: Age): number => (AGES.indexOf(age) >= AGES.indexOf('Bronze age') ? 2 : 1);


/** Coursed blocks of dressed stone, no two quite the same shade. */
function ashlar(c: Ctx, x: number, top: number, w: number, h: number, course: number, long: number, shades: string[], seed: number): void {
  box(c, '#6f6a66', x, top, w, h);
  for (let r = 0; r * course < h - 0.05; r++) {
    const bh = Math.min(course, h - r * course) - 0.17;
    let at = x - ((r % 2) * long) / 2;
    for (let k = 0; at < x + w; k++) {
      const from = Math.max(x, at);
      const to = Math.min(x + w, at + long - 0.17);
      if (to - from > 0.2) box(c, shades[(seed + r * 5 + k * 3 + ((r * k) % 2)) % shades.length], from, top + r * course, to - from, bh);
      at += long;
    }
  }
}

/** A round-headed window in a stone surround, with its sill. */
function arched(c: Ctx, x: number, sill: number, w: number, h: number, lit: boolean): void {
  const pane = (grow: number, color: string): void => {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x - grow, sill);
    c.lineTo(x - grow, sill - h + w / 2);
    c.arc(x + w / 2, sill - h + w / 2, w / 2 + grow, Math.PI, 0);
    c.lineTo(x + w + grow, sill);
    c.fill();
  };
  pane(0.67, '#e6dfd0');
  pane(0, lit ? '#ffd27a' : '#7fa8c8');
  box(c, '#e6dfd0', x + w / 2 - 0.17, sill - h, 0.33, h);
  box(c, '#e6dfd0', x, sill - h / 2, w, 0.33);
  box(c, '#bdb6a6', x - 1, sill, w + 2, 0.67);
}

/** The house of the later ages: broad, two floors, built of stone under a slate or tile roof. */
function stoneHouse(c: Ctx, x: number, floor: number, tick: number, age: Age): void {
  const ground = 11.67;
  const mid = floor - ground;
  const eaves = mid - 10;
  const trim = SHUTTERS[Math.floor(x / 7) % SHUTTERS.length];
  const style = Math.floor(x / 5) % 3;
  const warm = ['#c9bda6', '#bfb29b', '#d3c8b2', '#b8ab94'];
  const cool = ['#b9b8bc', '#a9a8ae', '#c6c5c8', '#b0afb4'];
  const shades = style === 1 ? cool : warm;
  const roof = age === 'Electric age' || age === 'Steam age' || age === 'Iron age' ? (style === 2 ? '#5a4a58' : '#465370') : '#a4483a';
  const night = isNight(tick);

  // chimneys first, so the roof sits in front of their feet
  for (const cx of style === 2 ? [x + 1] : [x + 1, x + 14]) {
    ashlar(c, cx, eaves - 9, 2.67, 6, 1, 1.5, cool, x);
    box(c, '#4b474c', cx - 0.33, eaves - 9.67, 3.33, 0.67);
    for (let k = 0; k < 3; k++) {
      const t = ((tick + k * 40 + cx * 7) % 120) / 120;
      dot(c, `rgba(220,220,232,${(0.45 * (1 - t)).toFixed(2)})`, cx + 1.3 + t * 2.5, eaves - 10 - t * 6, 0.6 + t * 1.1);
    }
  }
  // ground floor in big rough blocks, the floor above in finer ones
  ashlar(c, x - 1, mid, 19, ground, 1.67, 3.67, ['#a29a8c', '#958d80', '#ada595', '#8c857a'], x);
  ashlar(c, x - 1, eaves, 19, 10, 1.25, 2.67, shades, x + 2);
  // quoins turning the corners, and the stone band between the floors
  for (let r = 0; r * 1.67 < floor - eaves - 1.6; r++) {
    const w = r % 2 ? 1.67 : 2.67;
    for (const px of [x - 1, x + 18 - w]) box(c, '#e2dbcb', px, floor - (r + 1) * 1.67, w, 1.4);
  }
  box(c, '#e6dfd0', x - 1.67, mid - 0.67, 20.33, 1.33);
  box(c, 'rgba(25,12,8,0.3)', x - 1, mid + 0.67, 19, 0.67);
  for (const [k, wx] of [x + 1.33, x + 6.83, x + 12.33].entries()) {
    arched(c, wx, mid - 2.33, 3.33, 5.67, night && (x + k) % 3 !== 0);
  }
  if ((age === 'Steam age' || age === 'Electric age') && style !== 1) {
    box(c, '#2b2e36', x - 0.33, mid - 3, 17.67, 0.33);
    for (let k = x - 0.33; k <= x + 17; k += 1.33) box(c, '#2b2e36', k, mid - 3, 0.25, 2.33);
  }
  // shade down the side away from the sun and under the eaves
  box(c, 'rgba(25,12,8,0.16)', x + 16.33, eaves, 1.67, floor - eaves);
  box(c, 'rgba(25,12,8,0.34)', x - 1, eaves + 0.67, 19, 1);

  // the roof: broad and hipped, with a stone cornice
  c.fillStyle = roof;
  c.beginPath();
  c.moveTo(x - 3, eaves + 0.33);
  c.lineTo(x + 3, eaves - 6.33);
  c.lineTo(x + 14, eaves - 6.33);
  c.lineTo(x + 20, eaves + 0.33);
  c.fill();
  for (let r = 1; r < 6; r++) {
    const from = x - 3 + r * 0.95;
    const to = x + 20 - r * 0.95;
    line(c, 'rgba(15,10,20,0.45)', 0.15, from, eaves - r - 0.05, to, eaves - r - 0.05);
    for (let sx = from + 1 + (r % 2); sx < to; sx += 2) line(c, 'rgba(15,10,20,0.35)', 0.14, sx, eaves - r - 0.9, sx, eaves - r - 0.1);
  }
  box(c, '#e6dfd0', x + 3, eaves - 7, 11, 0.67);
  box(c, '#e6dfd0', x - 3, eaves + 0.33, 23, 0.67);
  // a dormer for some, a little gable over the middle for the rest
  if (style === 0) {
    ashlar(c, x + 6, eaves - 4.33, 5, 4.33, 1.1, 1.8, shades, x);
    arched(c, x + 7.33, eaves - 0.67, 2.33, 3, night);
    line(c, '#e6dfd0', 0.67, x + 5.3, eaves - 4.2, x + 8.5, eaves - 6.8, x + 11.7, eaves - 4.2);
  } else {
    dot(c, '#e6dfd0', x + 8.5, eaves - 3, 1.67);
    dot(c, night ? '#ffd27a' : '#7fa8c8', x + 8.5, eaves - 3, 1.1);
    line(c, '#e6dfd0', 0.25, x + 7.4, eaves - 3, x + 9.6, eaves - 3);
    line(c, '#e6dfd0', 0.25, x + 8.5, eaves - 4.1, x + 8.5, eaves - 1.9);
  }

  // the door, in an arch of pale stones
  arch(c, x + 3, floor, 5, 11);
  c.strokeStyle = '#e6dfd0';
  c.lineWidth = 0.9;
  c.beginPath();
  c.arc(x + 5.5, floor - 8.5, 3.1, Math.PI, 0);
  c.stroke();
  // the broad window beside it, with shutters and flowers
  box(c, '#e6dfd0', x + 10, floor - 9.33, 5.67, 5.67);
  box(c, night ? '#ffd27a' : '#7fa8c8', x + 10.5, floor - 8.83, 4.67, 4.67);
  for (const px of [x + 12.67]) box(c, '#e6dfd0', px, floor - 8.83, 0.33, 4.67);
  box(c, '#e6dfd0', x + 10.5, floor - 6.67, 4.67, 0.33);
  for (const sx of [x + 8.83, x + 15.67]) {
    box(c, trim, sx, floor - 9.33, 1.17, 5.67);
    for (let k = 1; k < 6; k++) box(c, 'rgba(0,0,0,0.3)', sx, floor - 9.33 + k * 0.95, 1.17, 0.18);
  }
  box(c, '#bdb6a6', x + 9.67, floor - 3.67, 6.33, 0.67);
  box(c, '#7a4a2a', x + 10.33, floor - 3, 5, 0.83);
  for (let k = 0; k < 5; k++) {
    dot(c, '#3f9b48', x + 10.8 + k, floor - 3.2, 0.45);
    dot(c, k % 2 ? '#ffd866' : '#f0607a', x + 10.8 + k, floor - 3.6, 0.35);
  }
  // a lamp by the door
  dot(c, 'rgba(255,200,90,0.25)', x + 1.33, floor - 8, night ? 2.4 : 1.2);
  box(c, '#2b2e36', x + 0.67, floor - 9, 1.33, 1.67);
  box(c, '#ffd166', x + 1, floor - 8.67, 0.67, 1);
}

function house(c: Ctx, x: number, floor: number, tick: number, age: Age): void {
  if (storeys(age) > 1) {
    stoneHouse(c, x, floor, tick, age);
    return;
  }
  const look = LOOKS[age];
  const ground = floor - (HOUSE_COST - 6);
  const wall = ground;
  const trim = SHUTTERS[Math.floor(x / 7) % SHUTTERS.length];

  // the wall's finish and the roof's covering
  box(c, look.wall, x + 1, ground, 15, floor - ground);
  // three ways of finishing the front, so that no two neighbours are quite alike
  const style = Math.floor(x / 5) % 3;
  const settled = AGES.indexOf(age) >= 2;
  if (settled && style === 1) {
    // a timber frame showing in the plaster
    for (const px of [x + 1, x + 8.33, x + 15.33]) box(c, '#6b4429', px, ground, 0.67, floor - ground);
    box(c, '#6b4429', x + 1, ground + 3, 15, 0.67);
    line(c, '#6b4429', 0.67, x + 8.6, ground + 0.6, x + 11, ground + 3);
    line(c, '#6b4429', 0.67, x + 15.6, ground + 0.6, x + 13.2, ground + 3);
  } else if (settled) {
    // dressed stones turning the corners
    for (let r = 0; r < 9; r++) {
      const w = r % 2 ? 1.33 : 2;
      box(c, '#cfc8b8', x + 1, floor - 3 - r * 1.33, w, 1);
      box(c, '#b9b2a3', x + 16 - w, floor - 3 - r * 1.33, w, 1);
    }
  }
  // depth: shade under the eaves and down the side away from the sun
  box(c, 'rgba(25,12,8,0.18)', x + 14.67, ground, 1.33, floor - ground);
  box(c, 'rgba(25,12,8,0.34)', x + 1, wall + 0.67, 15, 1.33);
  c.fillStyle = look.roof;
  c.beginPath();
  c.moveTo(x - 2, wall + 1);
  c.lineTo(x + 7.4, wall - 5);
  c.lineTo(x + 9.6, wall - 5);
  c.lineTo(x + 19, wall + 1);
  c.fill();

  c.fillStyle = 'rgba(20,8,6,0.22)';
  c.beginPath();
  c.moveTo(x + 8.5, wall - 5);
  c.lineTo(x + 9.6, wall - 5);
  c.lineTo(x + 19, wall + 1);
  c.lineTo(x + 8.5, wall + 1);
  c.fill();

  // chimney behind the right slope, with its smoke
  box(c, '#8a4a3c', x + 12.4, wall - 6, 2.2, 4);
  for (let r = 0; r < 4; r++) box(c, '#5f2f28', x + 12.4, wall - 6 + r + 0.85, 2.2, 0.15);
  box(c, '#3b2a2a', x + 12.1, wall - 6.6, 2.8, 0.7);
  for (let k = 0; k < 3; k++) {
    const t = ((tick + k * 40 + x * 7) % 120) / 120;
    dot(c, `rgba(220,220,232,${(0.45 * (1 - t)).toFixed(2)})`, x + 13.5 + t * 2.5, wall - 7 - t * 6, 0.6 + t * 1.1);
  }

  // shingles, and pale boards along the gable
  for (let r = 0; r < 6; r++) {
    const from = x - 2 + Math.round(r * 1.9);
    const to = x + 19 - Math.round(r * 1.9);
    const y = wall - r;
    line(c, look.seam, 0.15, from, y - 0.05, to, y - 0.05);
    for (let sx = from + 1 + (r % 2); sx < to; sx += 2) line(c, look.seam, 0.14, sx, y - 0.9, sx, y - 0.1);
  }
  line(c, '#f1d9ad', 0.55, x - 2.2, wall + 0.1, x + 7.2, wall - 6, x + 9.8, wall - 6, x + 19.2, wall + 0.1);
  line(c, '#4a2c1c', 0.6, x - 2, wall + 0.35, x + 19, wall + 0.35);
  dot(c, '#f1d9ad', x + 8.5, wall - 2.6, 1.5);
  dot(c, '#f6d680', x + 8.5, wall - 2.6, 1);
  line(c, '#6b4a2e', 0.2, x + 7.5, wall - 2.6, x + 9.5, wall - 2.6);
  line(c, '#6b4a2e', 0.2, x + 8.5, wall - 3.6, x + 8.5, wall - 1.6);

  // a porch hood on its brackets for some, a dormer in the roof for others
  if (style === 2 && settled) {
    box(c, look.roof, x + 8.4, wall - 4.4, 3.8, 2.6);
    box(c, '#4a2c1c', x + 9, wall - 3.6, 2.6, 2);
    box(c, '#f6d680', x + 9.33, wall - 3.33, 2, 1.67);
    line(c, '#f1d9ad', 0.67, x + 8, wall - 4.2, x + 10.3, wall - 6, x + 12.6, wall - 4.2);
  }
  footing(c, x, x + 3, floor, 2);
  footing(c, x + 8, x + 17, floor, 2);
  arch(c, x + 3, floor, 5, 11);
  if (style !== 1) {
    box(c, look.roof, x + 2.33, floor - 12.33, 6.33, 1);
    box(c, 'rgba(25,12,8,0.3)', x + 3, floor - 11.33, 5, 0.67);
    line(c, '#6b4429', 0.5, x + 2.6, floor - 11.4, x + 3.4, floor - 10);
    line(c, '#6b4429', 0.5, x + 8.4, floor - 11.4, x + 7.6, floor - 10);
  }
  box(c, '#8f8a86', x + 2, floor - 0.67, 7, 0.67);

  // window: frame, cross, shutters and a box of flowers
  c.strokeStyle = '#f4ead2';
  c.lineWidth = 0.45;
  c.strokeRect(x + 10, floor - 9, 4, 4);
  line(c, '#6b4a2e', 0.3, x + 12, floor - 9, x + 12, floor - 5);
  line(c, '#6b4a2e', 0.3, x + 10, floor - 7, x + 14, floor - 7);
  for (const sx of [x + 8.5, x + 14.4]) {
    box(c, trim, sx, floor - 9.2, 1.2, 4.4);
    for (let k = 1; k < 5; k++) box(c, 'rgba(0,0,0,0.3)', sx, floor - 9.2 + k * 0.85, 1.2, 0.18);
  }
  box(c, '#7a4a2a', x + 9.6, floor - 4.7, 4.8, 1);
  for (let k = 0; k < 5; k++) {
    dot(c, '#3f9b48', x + 10.1 + k, floor - 4.8, 0.45);
    dot(c, k % 2 ? '#ffd866' : '#f0607a', x + 10.1 + k, floor - 5.2, 0.35);
  }
  // by the wall: a water butt, a bench or a stack of firewood
  if (style === 0) {
    box(c, '#8a5a30', x + 15.33, floor - 4, 2.67, 4);
    for (const h of [3.33, 1.33]) box(c, '#3d4048', x + 15.33, floor - h, 2.67, 0.33);
    box(c, '#4f9fd8', x + 15.67, floor - 4.33, 2, 0.33);
  } else if (style === 1) {
    box(c, '#7a5533', x + 10, floor - 2.33, 5, 0.67);
    for (const k of [10.33, 14]) box(c, '#5a3d24', x + k, floor - 1.67, 0.67, 1.67);
  } else {
    for (const [dx, up] of [[15.6, 1], [16.9, 1], [16.25, 2.1]]) {
      dot(c, '#6b4a2e', x + dx, floor - up + 0.3, 0.75);
      dot(c, '#d9b27a', x + dx, floor - up + 0.3, 0.42);
    }
  }
}

/** Poles and planks round a house being done up, and how far along it is. */
function scaffold(c: Ctx, x: number, floor: number, done: number, floors: number): void {
  const tall = 17 + (floors - 1) * 10;
  for (const px of [x - 2.6, x + 8.5, x + 19.2]) box(c, '#c8a46a', px, floor - tall, 0.67, tall);
  for (let h = 6; h < tall; h += 6) box(c, '#a98550', x - 3, floor - h, 23.4, 0.67);
  box(c, '#2b2226', x + 3, floor - tall - 4, 11, 1.34);
  box(c, '#7dd35f', x + 3.33, floor - tall - 3.67, 10.34 * done, 0.67);
}

/** Every finished, undamaged house. */
export function drawHouses(c: Ctx, grid: Grid, people: Entity[], tick: number, sx: number, sy: number): void {
  const seen = new Set<number>();
  const store = storeOf(grid);
  const lookOf = (x: number): Age => AGES[store.look?.[x] ?? AGES.indexOf(ageOf(store))];
  const one = (x: number, floor: number) => {
    house(c, x, floor, tick, lookOf(x));
    const done = store.reno?.[x];
    if (done) scaffold(c, x, floor, done / RENOVATION, storeys(AGES[AGES.indexOf(ageOf(store))]));
  };
  c.save();
  c.scale(sx, sy);
  for (const e of people) {
    const b = e.body;
    if (!b || b.home === undefined || b.homeY === undefined || (b.built ?? 0) < HOUSE_COST || seen.has(b.home)) continue;
    seen.add(b.home);
    if (brokenRow(grid, b.home, b.homeY, HOUSE_COST, houseRow) < 0) one(b.home, b.homeY);
  }
  for (const v of storeOf(grid).vacant ?? []) {
    if (!seen.has(v.x) && brokenRow(grid, v.x, v.floor, HOUSE_COST, houseRow) < 0) one(v.x, v.floor);
  }
  c.restore();
}

/** The mill's stonework and its turning sails. */
export function drawMill(c: Ctx, grid: Grid, store: Store, tick: number, sx: number, sy: number): void {
  const m = store.mill;
  if (!m || !millDone(store) || brokenRow(grid, m.x, m.floor, MILL_ROWS, millRow) >= 0) return;
  const { x, floor } = m;
  const mid = x + MILL_WIDE / 2;
  c.save();
  c.scale(sx, sy);
  // a whitewashed tower on a stone foot
  c.fillStyle = '#e8dcc0';
  c.beginPath();
  c.moveTo(x, floor);
  c.lineTo(x + 2.4, floor - 17);
  c.lineTo(x + MILL_WIDE - 2.4, floor - 17);
  c.lineTo(x + MILL_WIDE, floor);
  c.fill();
  c.strokeStyle = '#8b7558';
  c.lineWidth = 0.35;
  c.stroke();
  footing(c, x, x + MILL_WIDE, floor, 3);
  arch(c, mid - 2, floor, 4, 8);
  dot(c, '#6b4a2e', mid, floor - 11, 1.4);
  dot(c, '#f6d680', mid, floor - 11, 1);
  line(c, '#6b4a2e', 0.2, mid - 1, floor - 11, mid + 1, floor - 11);
  // pointed cap
  c.fillStyle = '#a8433a';
  c.beginPath();
  c.moveTo(x + 1.4, floor - 16.6);
  c.quadraticCurveTo(mid, floor - 25, x + MILL_WIDE - 1.4, floor - 16.6);
  c.fill();
  line(c, '#f1d9ad', 0.5, x + 1.4, floor - 16.6, x + MILL_WIDE - 1.4, floor - 16.6);
  // four lattice sails
  c.translate(mid, floor - 17.5);
  c.rotate(tick * 0.012);
  for (let k = 0; k < 4; k++) {
    c.rotate(Math.PI / 2);
    box(c, 'rgba(248,240,218,0.92)', 2.5, 0.35, 8.5, 2.6);
    for (let l = 2.5; l <= 11; l += 1.7) line(c, '#8b6a45', 0.18, l, 0.35, l, 2.95);
    line(c, '#8b6a45', 0.18, 2.5, 1.65, 11, 1.65);
    line(c, '#8b6a45', 0.22, 2.5, 2.95, 11, 2.95);
    box(c, '#5c3a22', 0, -0.35, 11.3, 0.7);
  }
  dot(c, '#2b1c14', 0, 0, 1.1);
  dot(c, '#c9a35c', 0, 0, 0.45);
  c.restore();
}

/** The village hearth: a ring of stones, crossed logs, and flames while it is lit. */
export function drawHearth(c: Ctx, store: Store, tick: number, sx: number, sy: number): void {
  const h = store.hearth;
  if (!h) return;
  const x = (h.x + 0.5) * sx;
  const y = h.floor * sy;
  c.save();
  if (h.lit > 0) {
    addLight(h.x + 0.5, h.floor - 2, 26, 0.24);
    const glow = c.createRadialGradient(x, y - 2 * sy, 0, x, y - 2 * sy, 14 * sx);
    glow.addColorStop(0, 'rgba(255,160,60,0.45)');
    glow.addColorStop(1, 'rgba(255,160,60,0)');
    c.fillStyle = glow;
    c.fillRect(x - 14 * sx, y - 16 * sy, 28 * sx, 16 * sy);
  }
  c.strokeStyle = '#7a4d2a';
  c.lineWidth = Math.max(1.5, sx * 0.9);
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x - 2.5 * sx, y - 0.6 * sy);
  c.lineTo(x + 2.5 * sx, y - 2 * sy);
  c.moveTo(x + 2.5 * sx, y - 0.6 * sy);
  c.lineTo(x - 2.5 * sx, y - 2 * sy);
  c.stroke();
  if (h.lit > 0) {
    for (const [dx, tall, colour] of [[-1.3, 4, '#ff7a1a'], [1.2, 4.6, '#ff7a1a'], [0, 6, '#ff9d2e'], [0, 3.4, '#ffe07a']] as const) {
      const flick = 1 + 0.18 * Math.sin(tick / 5 + dx * 3 + tall);
      c.fillStyle = colour;
      c.beginPath();
      c.moveTo(x + (dx - 1.2) * sx, y - sy);
      c.quadraticCurveTo(x + (dx - 0.6) * sx, y - tall * 0.6 * sy, x + dx * sx, y - tall * flick * sy);
      c.quadraticCurveTo(x + (dx + 0.6) * sx, y - tall * 0.6 * sy, x + (dx + 1.2) * sx, y - sy);
      c.fill();
    }
  }
  c.fillStyle = '#8b8f9a';
  for (let k = -3; k <= 3; k += 1.5) {
    c.beginPath();
    c.ellipse(x + k * sx, y - 0.4 * sy, 0.75 * sx, 0.55 * sy, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

/** A headstone over a mound of fresh earth, with a flower left on it. */
/** The tree farm: a low rail fence, a stake at each planting place and a sign. */
export function drawGrove(ctx: CanvasRenderingContext2D, store: Pick<Store, 'grove'>, sx: number, sy: number): void {
  const g = store.grove;
  if (!g) return;
  ctx.save();
  ctx.scale(sx, sy);
  const f = g.floor;
  ctx.fillStyle = '#8b6a45';
  for (let x = g.x; x <= g.x + g.wide; x += 3.5) ctx.fillRect(x, f - 2.4, 0.5, 2.4);
  ctx.fillRect(g.x, f - 1.9, g.wide, 0.35);
  // each sapling is tied to a stake
  for (const s of g.spots) ctx.fillRect(s - 0.9, f - 4, 0.35, 4);
  ctx.textAlign = 'center';
  ctx.font = 'bold 2.6px sans-serif';
  ctx.fillStyle = 'rgba(255,244,214,0.92)';
  ctx.fillText('مزرعة الشجر', g.x + g.wide / 2, f + 4);
  ctx.restore();
}

/** The vein being worked under the incline: lumps of ore in the rock, fewer as it is taken out. */
export function drawVein(ctx: CanvasRenderingContext2D, grid: Grid, store: Pick<Store, 'vein'>, sx: number, sy: number): void {
  const v = store.vein;
  const cut = incline(grid);
  if (!v || v.left <= 0 || !cut) return;
  ctx.save();
  ctx.scale(sx, sy);
  const x = cut.x + v.k;
  const y = cut.floor + depthAt(v.k) + 3;
  const colour: Record<string, string> = { coal: '#25252c', copper: '#d98a54', iron: '#b0684f' };
  for (let i = 0; i < Math.ceil(v.left / 3); i++) {
    const dx = ((i * 5) % 11) - 5;
    const dy = ((i * 3) % 7) - 2;
    ctx.fillStyle = colour[v.raw] ?? '#888';
    ctx.fillRect(x + dx, y + dy, 1.6, 1.4);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(x + dx, y + dy, 0.6, 0.5);
  }
  ctx.restore();
}

export function drawGraves(ctx: CanvasRenderingContext2D, grid: Grid, store: Pick<Store, 'graves' | 'cemetery'>, sx: number, sy: number): void {
  const c = store.cemetery;
  if (c) {
    ctx.save();
    ctx.scale(sx, sy);
    ctx.textAlign = 'center';
    for (let x = c.x; x <= c.x + c.wide; x += 3) box(ctx, '#565b66', x, c.floor - 4, 0.45, 4);
    box(ctx, '#565b66', c.x, c.floor - 3.3, c.wide, 0.4);
    // the gate, its arch, and a dark cypress at the far end
    for (const x of [c.x - 0.8, c.x + 3.4]) box(ctx, '#8d8891', x, c.floor - 9, 1.2, 9);
    line(ctx, '#8d8891', 0.6, c.x - 0.2, c.floor - 9, c.x + 1.8, c.floor - 11);
    line(ctx, '#8d8891', 0.6, c.x + 1.8, c.floor - 11, c.x + 4, c.floor - 9);
    box(ctx, '#5a3a1e', c.x + c.wide - 2, c.floor - 3, 0.9, 3);
    ctx.fillStyle = '#2f5d46';
    ctx.beginPath();
    ctx.ellipse(c.x + c.wide - 1.55, c.floor - 9, 2, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = 'bold 2.6px sans-serif';
    ctx.fillStyle = 'rgba(255,244,214,0.92)';
    ctx.fillText('المقابر', c.x + c.wide / 2, c.floor + 4);
    ctx.restore();
  }
  for (const g of store.graves ?? []) {
    // a stone whose ground has been dug or washed from under it is not left hanging in the air
    const under = grid.type[g.floor * grid.width + g.x];
    if (under === MAT.EMPTY || under === MAT.WATER || under === MAT.SALT_WATER) continue;
    const cell = (dx: number, up: number, w: number, h: number, colour: string) => {
      ctx.fillStyle = colour;
      ctx.fillRect((g.x + dx) * sx, (g.floor - up - h + 1) * sy, w * sx, h * sy);
    };
    cell(-2, 1, 5, 1, '#6b4a30');
    cell(-1, 2, 3, 3, '#9a9da6');
    cell(-0.5, 5, 2, 1, '#9a9da6');
    cell(0.2, 2.5, 0.6, 2.4, '#4b4e57');
    cell(-0.4, 3.7, 1.8, 0.5, '#4b4e57');
    cell(2.2, 2, 0.4, 1, '#3f8f4a');
    cell(1.9, 3, 1, 1, '#f472b6');
  }
}

/**
 * The paving itself, over one unbroken run of the street: a kerb of long dressed slabs, and under
 * it two courses of big setts laid to break joint. The overlay has only a few pixels to a cell, so
 * everything is measured in thirds of a cell: anything finer smears into speckle.
 */
function paveRun(c: Ctx, from: number, to: number, floor: number, deep: boolean): void {
  const u = 1 / 3;
  // earth and sand between the stones
  box(c, '#7a6248', from, floor, to - from, deep ? 3 : 5 * u);
  const tones = ['#b7a48a', '#9f8b74', '#c6b59a', '#8f8276', '#ab9478'];
  for (let n = 0; n < (deep ? 2 : 1); n++) {
    const y = floor + 0.55 + n * 1.15;
    // rounded stones of uneven size, each keeping its place however far the paving has got
    for (let i = Math.ceil((from - n) / 2); i * 2 + n + 1.7 <= to; i++) {
      const h = (i * 7 + n * 3) & 15;
      const x = i * 2 + n + 0.9;
      c.fillStyle = tones[h % tones.length];
      c.beginPath();
      c.ellipse(x, y, 0.8 + (h % 3) * 0.08, 0.48 + (h % 2) * 0.06, 0, 0, Math.PI * 2);
      c.fill();
      box(c, 'rgba(255,244,220,0.35)', x - 0.45, y - 0.42, 0.8, u * 0.7);
    }
  }
  // a low stone kerb
  for (let i = Math.floor(from / 4); i * 4 < to; i++) {
    const x0 = Math.max(from, i * 4);
    const x1 = Math.min(to, i * 4 + 4 - u);
    if (x1 - x0 < u) continue;
    box(c, i % 2 ? '#cbbfa6' : '#bcae94', x0, floor - u, x1 - x0, 2 * u);
  }
}

/**
 * Cobbles laid along the street. The farmland is left as earth, and so is anywhere that is no
 * longer solid ground (dug, flooded or bridged).
 */
export function drawRoad(c: Ctx, grid: Grid, store: Store, tick: number, sx: number, sy: number): void {
  const r = store.road;
  if (!r?.laid) return;
  const f = store.field;
  const end = Math.min(r.x0 + r.laid, r.x1 + 1, grid.width);
  const solid = (x: number, y: number) => {
    const id = grid.type[y * grid.width + x];
    return id === MAT.SOIL || id === MAT.WET_SOIL || id === MAT.STONE;
  };
  const homes = (store.vacant ?? []).map((v) => v.x).concat(Object.keys(store.look ?? {}).map(Number));
  const paved = (x: number) => !(f && x >= f.x - 2 && x < f.x + f.wide + 2) && solid(x, r.floor);
  c.save();
  c.scale(sx, sy);
  let from = -1;
  let deep = false;
  for (let x = r.x0; x <= end; x++) {
    const on = x < end && paved(x);
    // the lower course is only there where there is ground to bed it in
    const under = on && r.floor + 2 < grid.height && solid(x, r.floor + 1) && solid(x, r.floor + 2);
    if (from >= 0 && (!on || under !== deep)) {
      paveRun(c, from, x, r.floor, deep);
      from = -1;
    }
    if (on && from < 0) {
      from = x;
      deep = under;
    }
  }
  for (let x = r.x0; x < end; x++) {
    if (!paved(x)) continue;
    // lamp posts go up along the paved stretch, lit after dark
    if ((x - r.x0) % 34 === 12 && !onWork(store, x - 1, x + 2) && !homes.some((h) => x > h - 3 && x < h + 20) && grid.type[(r.floor - 9) * grid.width + x] === MAT.EMPTY) {
      const night = isNight(tick);
      if (night) {
        addLight(x + 0.5, r.floor - 9, 17, 0.16);
        c.fillStyle = 'rgba(255,196,100,0.16)';
        c.beginPath();
        c.arc(x + 0.5, r.floor - 10.5, 6, 0, Math.PI * 2);
        c.fill();
      }
      box(c, '#3d4048', x + 0.3, r.floor - 10, 0.4, 10);
      box(c, '#3d4048', x - 0.3, r.floor - 0.8, 1.6, 0.8);
      box(c, night ? '#ffd27a' : '#c9d3df', x - 0.2, r.floor - 11.6, 1.4, 1.6);
      box(c, '#2b2e36', x - 0.45, r.floor - 12.1, 1.9, 0.5);
    }
  }
  c.restore();
}

/** The winding engine before the mine: a brick house, a boiler stack and a great turning wheel. */
export function drawEngine(c: Ctx, grid: Grid, store: Store, tick: number, sx: number, sy: number): void {
  const m = store.mine;
  if (!m || !has(store, 'steam') || undermined(grid, m.x0 - 14, m.floor, 11)) return;
  const x = m.x0 - 14;
  const f = m.floor;
  c.save();
  c.scale(sx, sy);
  box(c, '#8e4636', x, f - 9, 6, 9);
  for (let h = 2; h < 9; h += 2) box(c, '#6e3428', x, f - h, 6, 0.33);
  box(c, '#3f3d4a', x - 0.67, f - 10.33, 7.34, 1.33);
  box(c, '#5a3a32', x + 1, f - 19, 1.67, 9);
  box(c, '#2b2226', x + 0.67, f - 19.67, 2.33, 0.67);
  for (let k = 0; k < 3; k++) {
    const t = ((tick + k * 40) % 120) / 120;
    dot(c, `rgba(225,225,235,${(0.55 * (1 - t)).toFixed(2)})`, x + 1.8 - t * 3, f - 20.5 - t * 7, 0.8 + t * 1.6);
  }
  box(c, tick % 16 < 8 ? '#ff7a2f' : '#ffb347', x + 1.33, f - 3, 2.33, 2);
  // the wheel and the rod that drives it
  const a = tick / 14;
  const wx = x + 9.33;
  const wy = f - 4.33;
  c.strokeStyle = '#30333c';
  c.lineWidth = 0.8;
  c.beginPath();
  c.arc(wx, wy, 3.67, 0, Math.PI * 2);
  c.stroke();
  for (let k = 0; k < 4; k++) {
    const t = a + (k * Math.PI) / 4;
    line(c, '#6c7080', 0.45, wx - Math.cos(t) * 3.4, wy - Math.sin(t) * 3.4, wx + Math.cos(t) * 3.4, wy + Math.sin(t) * 3.4);
  }
  line(c, '#c9ced9', 0.67, x + 6, f - 6, wx + Math.cos(a) * 2.4, wy + Math.sin(a) * 2.4);
  dot(c, '#c9ced9', wx, wy, 0.8);
  c.restore();
}

/** A station by the store and poles carrying wire along the line: drawn behind the houses. */
export function drawStation(c: Ctx, grid: Grid, store: Store, tick: number, sx: number, sy: number): void {
  const l = rails(store);
  if (!l) return;
  const f = l.floor;
  const night = isNight(tick);
  c.save();
  c.scale(sx, sy);
  const poles: number[] = [];
  for (let x = l.from + 14; x < l.to - 8; x += 44) if (grid.type[f * grid.width + x] !== MAT.EMPTY) poles.push(x);
  for (const x of poles) {
    box(c, '#5a3d24', x, f - 30, 0.67, 30);
    for (const h of [29.5, 27.5]) box(c, '#3a2718', x - 1.67, f - h, 4, 0.33);
  }
  for (let k = 1; k < poles.length; k++) {
    for (const h of [29.5, 27.5]) line(c, 'rgba(30,30,40,0.55)', 0.15, poles[k - 1], f - h, (poles[k - 1] + poles[k]) / 2, f - h + 1.5, poles[k], f - h);
  }
  // the platform roof on iron columns, with a gabled booking office and its clock
  const x = l.from - 34;
  box(c, '#9c4a39', x, f - 16, 11, 16);
  for (let h = 2; h < 16; h += 2) box(c, '#7c382c', x, f - h, 11, 0.2);
  c.fillStyle = '#3f3d4a';
  c.beginPath();
  c.moveTo(x - 1, f - 16);
  c.lineTo(x + 5.5, f - 22);
  c.lineTo(x + 12, f - 16);
  c.fill();
  dot(c, '#f4ead2', x + 5.5, f - 17.5, 2);
  line(c, '#2b2226', 0.3, x + 5.5, f - 19, x + 5.5, f - 17.5, x + 6.7, f - 17.5);
  box(c, '#4a2c1c', x + 4, f - 7, 3, 7);
  for (const wx of [x + 1, x + 8]) box(c, night ? '#ffd27a' : '#8fb4cf', wx, f - 11, 2, 3);
  box(c, '#3f3d4a', x + 11, f - 13, 27, 1.33);
  for (let k = x + 11; k < x + 38; k += 2) box(c, '#d8cfbc', k, f - 11.67, 1, 0.67);
  for (let k = x + 18; k <= x + 37; k += 9.5) box(c, '#2b2e36', k, f - 12, 0.5, 12);
  box(c, '#efe6d0', x + 19, f - 16.5, 14, 3.2);
  c.fillStyle = '#2b2226';
  c.font = 'bold 2.6px sans-serif';
  c.textAlign = 'center';
  c.fillText('المحطة', x + 26, f - 14);
  c.restore();
}

/** The rails along the street, and a steam locomotive with its tender, two wagons and a coach. */
export function drawTrain(c: Ctx, grid: Grid, store: Store, tick: number, sx: number, sy: number): void {
  const l = rails(store);
  if (!l) return;
  const f = l.floor;
  const firm = (x: number) => {
    const id = grid.type[f * grid.width + Math.max(0, Math.min(grid.width - 1, Math.floor(x)))];
    return id !== MAT.EMPTY && id !== MAT.WATER;
  };
  c.save();
  c.scale(sx, sy);
  const start = Math.max(0, l.from - 56);
  const road = store.road;
  const cobbled = (x: number) => !!road?.laid && x >= road.x0 && x < road.x0 + road.laid;
  for (let x = start; x < l.to + 2; x += 3) if (firm(x) && !cobbled(x)) box(c, '#5a3d24', x, f - 0.33, 1.67, 0.67);
  box(c, 'rgba(70,62,54,0.75)', start, f - 0.45, l.to + 2 - start, 0.22);
  const at = trainAt(l, tick);
  const d = at.dir;
  // the whole train always lies on the village side of its mark, so it never runs into the rock;
  // at each end the engine changes ends
  const LONG = 58;
  const head = d > 0 ? at.x : at.x - LONG;
  const car = (back: number) => head - d * back;
  const spin = at.halt ? 0 : (d * tick * 0.22) / 1.6;
  const wheel = (x: number, r: number) => {
    const y = f - 0.8 - r;
    dot(c, '#1b1d22', x, y, r);
    dot(c, '#a3382f', x, y, r * 0.72);
    for (let k = 0; k < 3; k++) {
      const a = spin + (k * Math.PI) / 3;
      line(c, '#1b1d22', 0.22, x - Math.cos(a) * r * 0.7, y - Math.sin(a) * r * 0.7, x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7);
    }
    dot(c, '#d7dbe2', x, y, r * 0.22);
  };
  const lumps: Record<string, string> = { clay: '#c7784f', coal: '#2a2a30', copper: '#d98a54', iron: '#8fa0b4' };
  const kinds = Object.keys(store.wagons ?? {});
  const coupling = (back: number) => firm(car(back)) && box(c, '#2b2e36', car(back) - 1, f - 4, 2, 0.67);

  // the tender with the engine's coal
  let x = car(21);
  coupling(15.5);
  if (firm(x)) {
    box(c, '#1f4736', x - 4.5, f - 8, 9, 5);
    box(c, '#d9a94a', x - 4.5, f - 8, 9, 0.5);
    box(c, '#d9a94a', x - 4.5, f - 3.8, 9, 0.33);
    for (let k = 0; k < 6; k++) dot(c, '#22222a', x - 3.3 + k * 1.33, f - 8.3 - (k % 2) * 0.8, 1.1);
    wheel(x - 2.4, 1.5);
    wheel(x + 2.4, 1.5);
  }
  // two iron wagons of ore
  [33, 44].forEach((back, n) => {
    x = car(back);
    coupling(back - 5.5);
    if (!firm(x)) return;
    const kind = kinds[n % Math.max(1, kinds.length)];
    if (kind) for (let k = 0; k < 6; k++) dot(c, lumps[kind] ?? '#8d8891', x - 3.3 + k * 1.33, f - 8.5 - (k % 2), 1.2);
    box(c, '#6e4a33', x - 4.5, f - 8, 9, 5);
    for (let k = -4.5; k <= 4; k += 2.8) box(c, '#3d4048', x + k, f - 8, 0.5, 5);
    box(c, '#3d4048', x - 4.8, f - 8.4, 9.6, 0.67);
    wheel(x - 2.6, 1.5);
    wheel(x + 2.6, 1.5);
  });
  // a passenger coach, its windows lit after dark
  x = car(55);
  coupling(49.5);
  if (firm(x)) {
    box(c, '#8e2f36', x - 5, f - 11, 10, 8);
    box(c, '#2b2226', x - 5.6, f - 12, 11.2, 1.2);
    box(c, '#d9a94a', x - 5, f - 5.5, 10, 0.4);
    for (let k = -4; k <= 2; k += 3) box(c, isNight(tick) ? '#ffd27a' : '#bcd8ec', x + k, f - 9.8, 2, 3);
    wheel(x - 3, 1.5);
    wheel(x + 3, 1.5);
  }

  // the locomotive, nose towards the way it is going
  x = head;
  const part = (colour: string, from: number, to: number, y: number, h: number) => box(c, colour, Math.min(x + d * from, x + d * to), y, Math.abs(to - from), h);
  part('#22252c', -12, 9, f - 4.6, 1.2); // frame
  part('#2f6b4f', -5, 7, f - 10, 5.6); // boiler
  part('rgba(255,255,255,0.22)', -5, 7, f - 9.3, 0.8);
  for (const k of [-2, 2, 5.5]) part('#d9a94a', k, k + 0.5, f - 10, 5.6); // bands
  part('#1b1d22', 7, 9, f - 10.3, 6); // smokebox
  dot(c, '#d7dbe2', x + d * 9, f - 7.3, 0.6);
  part('#1f4736', -12, -5, f - 13, 8.6); // cab
  part(isNight(tick) ? '#ffd27a' : '#bcd8ec', -10.6, -6.6, f - 11.5, 3);
  part('#d9a94a', -12, -5, f - 7, 0.4);
  part('#8e4636', -13, -4, f - 14.2, 1.4); // cab roof
  part('#1b1d22', 5, 7.4, f - 14, 4); // funnel
  part('#d9a94a', 4.5, 7.9, f - 15, 1.2);
  part('#d9a94a', 0, 2.6, f - 12, 2); // dome
  dot(c, '#d9a94a', x + d * 1.3, f - 12, 1.3);
  part('#1b1d22', -3, -2, f - 11.3, 1.3); // whistle
  part('#ffe7a0', 9, 10, f - 9.5, 1.4); // lamp
  c.fillStyle = '#c2483f'; // cowcatcher
  c.beginPath();
  c.moveTo(x + d * 8.5, f - 4.6);
  c.lineTo(x + d * 12, f - 1);
  c.lineTo(x + d * 8.5, f - 1);
  c.fill();
  wheel(x - d * 8.5, 2.6);
  wheel(x - d * 3, 2.6);
  wheel(x + d * 3, 1.6);
  wheel(x + d * 7, 1.6);
  // the rod that drives the great wheels
  const rx = Math.cos(spin) * 1.2;
  const ry = Math.sin(spin) * 1.2;
  line(c, '#d7dbe2', 0.6, x - d * 8.5 + rx, f - 3.4 + ry, x - d * 3 + rx, f - 3.4 + ry);
  line(c, '#d7dbe2', 0.45, x - d * 3 + rx, f - 3.4 + ry, x + d * 5, f - 3.4);
  part('#8a8f9c', 4, 7, f - 4.5, 2); // cylinder
  for (let k = 0; k < 6; k++) {
    const t = ((tick + k * 18) % 108) / 108;
    dot(c, `rgba(235,235,245,${(0.65 * (1 - t)).toFixed(2)})`, x + d * 6.2 - (at.halt ? 0 : d * t * 16), f - 16 - t * 10, 1 + t * 2.8);
  }
  if (at.halt) for (let k = 0; k < 3; k++) {
    const t = ((tick + k * 20) % 60) / 60;
    dot(c, `rgba(235,235,245,${(0.45 * (1 - t)).toFixed(2)})`, x + d * (6 + t * 5), f - 2 - t * 2, 0.8 + t * 1.4);
  }
  c.restore();
}

/** Fireworks over the square while a new age is celebrated, with its name across the sky. */
export function drawFeast(c: Ctx, store: Store, tick: number, sx: number, sy: number): void {
  const floor = store.road?.floor ?? store.floor;
  if (!store.feast || !(floor >= 0)) return;
  const x0 = store.road?.x0 ?? 40;
  const span = (store.road?.x1 ?? 200) - x0;
  const mid = store.x >= 0 ? store.x : x0 + 80;
  c.save();
  c.scale(sx, sy);
  const tones = ['#ffd866', '#ff6b7a', '#6fe0ff', '#b98cff', '#7dff9a'];
  // a volley over the square, and more all along the street so it is seen wherever you look
  for (let k = 0; k < 12; k++) {
    const age = (tick + k * 37) % 150;
    const x = k < 5 ? mid + ((k * 53) % 90) - 45 : x0 + ((k * 97) % Math.max(1, span));
    const top = floor - 34 - ((k * 17) % 22);
    if (age < 50) {
      // the rocket climbing
      box(c, '#ffe9b0', x, floor - 4 - ((floor - 4 - top) * age) / 50, 0.67, 2);
      continue;
    }
    const t = (age - 50) / 100;
    c.globalAlpha = 1 - t;
    for (let n = 0; n < 16; n++) {
      const a = (n * Math.PI) / 8;
      const far = 3 + t * 15 * (n % 2 ? 1 : 0.65);
      box(c, tones[(k + Math.floor(tick / 150)) % tones.length], x + Math.cos(a) * far, top + Math.sin(a) * far + t * t * 8, 1, 1);
    }
    c.globalAlpha = 1;
  }
  // bunting strung between two poles across the square
  for (const x of [mid - 30, mid + 32]) box(c, '#6b4a2e', x, floor - 20.5, 0.67, 20.5);
  for (let k = 0; k <= 30; k++) {
    const x = mid - 30 + k * 2;
    const y = floor - 20 + Math.sin((k / 30) * Math.PI) * 3;
    box(c, '#4a3a24', x, y, 2, 0.33);
    box(c, tones[k % tones.length], x + 0.33, y + 0.33, 1.33, 1.67);
  }
  c.restore();
}

/** The mine once it is worked: a timbered entrance, a track for the ore tub, and lamps. */
export function drawMine(c: Ctx, grid: Grid, store: Store, tick: number, sx: number, sy: number): void {
  const m = store.mine;
  if (!m || !has(store, 'mining') || undermined(grid, m.x0 - 3, m.floor, 9)) return;
  c.save();
  c.scale(sx, sy);
  const { x0, x1, floor } = m;
  // inside the mountain it is dark rock behind, held by timber sets, as in any gallery
  for (let x = x0; x < x1; x++) {
    let roof = floor - 1;
    while (roof > floor - 40 && roof >= 0 && grid.type[roof * grid.width + x] === MAT.EMPTY) roof--;
    if (roof <= floor - 40 || roof < 0) continue;
    for (let y = roof + 1; y < floor; y++) box(c, (x * 5 + y * 3) % 13 === 0 ? '#3a2c30' : (x + y * 7) % 9 === 0 ? '#22181a' : '#2a1e1f', x, y, 1.05, 1.05);
    if ((x - x0) % 9 === 2 && x > x0 + 6) timberSet(c, x, roof + 1, floor - roof - 1);
  }
  // the portal
  for (const x of [x0 - 1.6, x0 + 3]) box(c, '#7a5533', x, floor - 17, 1.4, 17);
  box(c, '#8b6a45', x0 - 3, floor - 18.6, 9, 1.8);
  for (let x = x0 + 16; x < x1; x += 18) lantern(c, x, floor - 15.4, tick);
  c.restore();
}

/** A set of timber: a post against the wall and a braced cap under the roof. */
function timberSet(c: Ctx, x: number, top: number, high: number): void {
  box(c, '#8a6239', x, top, 1.2, high);
  box(c, '#6b4a2e', x + 0.8, top, 0.4, high);
  box(c, '#a87b47', x - 2, top, 5.2, 1.2);
  const brace = Math.min(4, high / 2);
  line(c, '#8a6239', 0.5, x + 1, top + brace, x + 3, top + 1.2);
  line(c, '#8a6239', 0.5, x + 0.2, top + brace, x - 1.8, top + 1.2);
}

/** A lamp hung from the roof, with its glow. */
function lantern(c: Ctx, x: number, top: number, tick: number): void {
  addLight(x + 0.5, top + 3.4, 14, 0.14);
  line(c, '#4b4f5a', 0.2, x + 0.5, top, x + 0.5, top + 2.4);
  dot(c, 'rgba(255,190,80,0.16)', x + 0.5, top + 3.4, 5.5);
  dot(c, 'rgba(255,200,90,0.3)', x + 0.5, top + 3.4, 2.4);
  box(c, '#2b2e36', x - 0.2, top + 2.4, 1.4, 1.9);
  box(c, tick % 50 < 25 ? '#ffd166' : '#ffe29a', x + 0.1, top + 2.8, 0.8, 1.2);
}

/** Galleries in drawn rock: dark behind, timber sets, lamps, and a track along the floor. */
export function drawBores(c: Ctx, grid: Grid, store: Store, tick: number, sx: number, sy: number): void {
  if (!store.bores?.length) return;
  const w = grid.width;
  const open = (x: number, y: number): boolean => y >= 0 && y < grid.height && grid.type[y * w + x] === MAT.EMPTY;
  c.save();
  c.scale(sx, sy);
  for (const bore of store.bores) {
    bore.floors.forEach((floor, k) => {
      const x = bore.x + bore.dir * k;
      // the rock behind, only where there is still a roof of some sort overhead
      let roof = Math.max(0, floor - 40);
      while (roof < floor && open(x, roof)) roof++;
      for (let y = roof; y < floor; y++) if (open(x, y)) box(c, (x * 5 + y * 3) % 13 === 0 ? '#3a2c30' : (x + y * 7) % 9 === 0 ? '#22181a' : '#2a1e1f', x, y, 1.05, 1.05);
      const top = floor - BORE_HIGH;
      if (k % 9 === 2) timberSet(c, x, top, BORE_HIGH);
      if (k % 18 === 11) lantern(c, x, top, tick);
    });
    // the timbered mouth
    const mouth = bore.x - (bore.dir > 0 ? 1.4 : -1);
    if (bore.floors.length) {
      box(c, '#7a5533', mouth, bore.base - BORE_HIGH - 1, 1.6, BORE_HIGH + 1);
      box(c, '#8b6a45', mouth - 2, bore.base - BORE_HIGH - 2.6, 5.6, 1.8);
    }
  }
  c.restore();
}

/** Ripe fruit hanging in the crowns: what is there to be picked. */
export function drawFruit(c: Ctx, grid: Grid, sx: number, sy: number): void {
  c.save();
  c.scale(sx, sy);
  for (const f of ripe(grid)) {
    for (const [dx, dy] of [[-2, 3], [1, 2], [2, 5], [-1, 6], [0, 4]]) {
      const x = f.x + dx;
      const y = f.y + dy;
      if (x < 0 || x >= grid.width || y >= grid.height || grid.type[y * grid.width + x] !== MAT.TREE) continue;
      dot(c, '#f2792b', x + 0.5, y + 0.5, 0.75);
      dot(c, '#ffc46b', x + 0.3, y + 0.3, 0.25);
    }
  }
  c.restore();
}

/** The cut-away mine reads as dark rock behind, held up by timber, not as open sky. */
export function drawDig(c: Ctx, grid: Grid, tick: number, sx: number, sy: number): void {
  const cut = incline(grid);
  if (!cut) return;
  c.save();
  c.scale(sx, sy);
  const open = (x: number, y: number): boolean => y < grid.height && grid.type[y * grid.width + x] === MAT.EMPTY;
  for (let k = 0; k < cut.long; k++) {
    const x = cut.x + k;
    for (let y = cut.floor; y < Math.min(grid.height, cut.floor + depthAt(k)); y++) {
      if (!open(x, y)) continue;
      box(c, (x * 5 + y * 3) % 13 === 0 ? '#3a2c30' : (x + y * 7) % 9 === 0 ? '#22181a' : '#2a1e1f', x, y, 1.05, 1.05);
    }
  }
  // the same timber, lamps and rails as any gallery, as far as it has been cut
  for (let k = 0; k < cut.long; k++) {
    const x = cut.x + k;
    const deep = depthAt(k);
    const floor = cut.floor + deep;
    if (!open(x, floor - 1)) continue;
    if (deep >= 6 && k % 9 === 2) timberSet(c, x, cut.floor, deep);
    if (deep >= 9 && k % 18 === 11) lantern(c, x, cut.floor, tick);
  }
  c.restore();
}

/** Ore heaped at the mine mouth, waiting for the porter. */
export function drawOrePile(c: Ctx, grid: Grid, store: Store, sx: number, sy: number): void {
  const cut = incline(grid);
  const lumps = Object.entries(store.pile ?? {}).flatMap(([raw, n]) => Array<string>(Math.ceil((n ?? 0) / 2)).fill(raw));
  if (!cut || !lumps.length) return;
  const tint: Record<string, string> = { clay: '#b9774f', coal: '#2f2f36', copper: '#c9773d', iron: '#8d99ae' };
  c.save();
  c.scale(sx, sy);
  lumps.slice(0, 21).forEach((raw, k) => {
    // a cone: six on the floor, then five, four, and so on up
    let row = 0;
    let at = k;
    while (at >= 6 - row) at -= 6 - row++;
    c.fillStyle = tint[raw] ?? '#a3a0a8';
    c.beginPath();
    c.arc(cut.x - 9 + row * 0.55 + at * 1.15, cut.floor - 0.7 - row * 1.05, 0.75, 0, Math.PI * 2);
    c.fill();
  });
  c.restore();
}

/** Felled timber waiting where it was cut, stacked end on. */
export function drawLogPile(c: Ctx, grid: Grid, store: Store, sx: number, sy: number): void {
  const n = store.logs ?? 0;
  const at = store.logAt;
  if (n <= 0 || at === undefined) return;
  let floor = 0;
  while (floor < grid.height - 1 && grid.type[floor * grid.width + at] !== MAT.SOIL && grid.type[floor * grid.width + at] !== MAT.WET_SOIL && grid.type[floor * grid.width + at] !== MAT.STONE) floor++;
  c.save();
  c.scale(sx, sy);
  const rows = [4, 3, 2, 1];
  let left = Math.min(10, Math.ceil(n / 8));
  for (let r = 0; r < rows.length && left > 0; r++) {
    for (let k = 0; k < rows[r] && left > 0; k++, left--) {
      const x = at - 3 + r + k * 2;
      const y = floor - 1 - r * 1.7;
      dot(c, '#6b4423', x, y, 1);
      dot(c, '#d9ab6b', x, y, 0.6);
    }
  }
  c.restore();
}

/** Bridges get a handrail and posts, and the pavilion its pennant and lamp, once they are whole. */
export function drawCarpentry(c: Ctx, grid: Grid, people: Entity[], tick: number, sx: number, sy: number): void {
  c.save();
  c.scale(sx, sy);
  const w = grid.width;
  const plank = (i: number) => grid.type[i] === MAT.WOOD && grid.seed[i] === PART.PLANK;
  for (let i = grid.type.indexOf(MAT.WOOD); i >= 0; i = grid.type.indexOf(MAT.WOOD, i + 1)) {
    if (!plank(i) || (i % w > 0 && plank(i - 1))) continue;
    let n = 1;
    while ((i % w) + n < w && plank(i + n)) n++;
    if (n < 4) continue;
    const x = i % w;
    const y = (i / w) | 0;
    box(c, '#c8a46a', x, y - 3.6, n, 0.4);
    for (let k = 0; k < n; k += 3) box(c, '#8b6a45', x + k, y - 3.6, 0.45, 3.6);
    box(c, '#8b6a45', x + n - 0.45, y - 3.6, 0.45, 3.6);
  }
  const seen = new Set<number>();
  for (const e of people) {
    const b = e.body;
    if (!b || b.hallX === undefined || b.hallY === undefined || seen.has(b.hallX)) continue;
    seen.add(b.hallX);
    if (hallBuilt(grid, b.hallX, b.hallY) < HALL_ROWS) continue;
    const mid = b.hallX + HALL_WIDE / 2;
    const top = b.hallY - HALL_ROWS;
    box(c, '#6b4a2e', mid - 0.15, top - 6, 0.3, 6);
    c.fillStyle = '#2f7d8c';
    c.beginPath();
    c.moveTo(mid + 0.15, top - 6);
    c.lineTo(mid + 4 + Math.sin(tick / 14) * 0.5, top - 5);
    c.lineTo(mid + 0.15, top - 3.8);
    c.fill();
    const night = isNight(tick);
    box(c, '#4a3a24', mid - 0.1, top + 2, 0.2, 1.4);
    if (night) box(c, 'rgba(255,190,90,0.2)', mid - 2.4, top + 2, 4.8, 4.6);
    box(c, night ? '#ffd27a' : '#8a6f4a', mid - 0.6, top + 3.4, 1.2, 1.4);
  }
  c.restore();
}

/** Once there is electricity, lamps light the street from end to end. */
export function drawLamps(c: Ctx, grid: Grid, store: Store, sx: number, sy: number): void {
  const r = store.road;
  if (!has(store, 'electricity') || !r) return;
  c.save();
  c.scale(sx, sy);
  for (let x = r.x0 + 12; x < Math.min(r.x1, grid.width - 4); x += 46) {
    const under = grid.type[r.floor * grid.width + x];
    if (under === MAT.EMPTY || under === MAT.WATER) continue;
    box(c, '#2b2e36', x, r.floor - 15, 0.8, 15);
    box(c, '#2b2e36', x - 0.6, r.floor - 16.2, 2, 1.2);
    dot(c, 'rgba(255,226,140,0.18)', x + 0.4, r.floor - 14.4, 6);
    dot(c, '#ffe9a0', x + 0.4, r.floor - 14.4, 1);
    addLight(x + 0.4, r.floor - 12, 28, 0.14, '255,226,140');
  }
  c.restore();
}
