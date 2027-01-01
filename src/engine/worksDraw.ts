/** How each public building looks, in cell units, standing on its floor row. */
import { MAT } from '../types/sandbox';
import type { Grid } from './grid';
import { AGES, ageOf } from './techTree';
import { isNight, type Store } from './humanTown';
import { addLight } from './nightDraw';
import { WORKS, type Work, type WorkKind } from './humanWorks';

type Ctx = CanvasRenderingContext2D;

const box = (c: Ctx, color: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
};
const poly = (c: Ctx, color: string, ...p: number[]) => {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.closePath();
  c.fill();
};
const line = (c: Ctx, color: string, width: number, ...p: number[]) => {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.stroke();
};
const dot = (c: Ctx, color: string, x: number, y: number, r: number) => {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
};
const smoke = (c: Ctx, x: number, y: number, tick: number) => {
  for (let k = 0; k < 3; k++) {
    const t = ((tick + k * 40) % 120) / 120;
    dot(c, `rgba(220,220,232,${(0.45 * (1 - t)).toFixed(2)})`, x + t * 2.5, y - t * 6, 0.6 + t * 1.1);
  }
};
/** A jar with a neck. */
const jar = (c: Ctx, color: string, x: number, floor: number) => {
  dot(c, color, x, floor - 1, 1);
  box(c, color, x - 0.4, floor - 2.8, 0.8, 1);
  box(c, '#5a3720', x - 0.6, floor - 3, 1.2, 0.3);
};
/** Walls with a doorway; courses of brick or stone when a mortar colour is given. */
const walls = (c: Ctx, color: string, x: number, floor: number, w: number, h: number, mortar?: string) => {
  box(c, color, x, floor - h, w, h);
  if (mortar) {
    for (let r = 1; r < h; r += 1.5) {
      box(c, mortar, x, floor - r, w, 0.14);
      for (let k = x + ((r / 1.5) % 2 < 1 ? 1.2 : 2.4); k < x + w; k += 2.4) box(c, mortar, k, floor - r - 1.4, 0.14, 1.4);
    }
  }
  // lit from the left, shaded under the roof and down the far side
  box(c, 'rgba(255,240,210,0.2)', x, floor - h, 0.67, h);
  box(c, 'rgba(25,12,8,0.22)', x + w - 1.33, floor - h, 1.33, h);
  box(c, 'rgba(25,12,8,0.3)', x, floor - h, w, 1.33);
};
/** The far slope of a gable lies in shade, and the eaves and ridge are edged with timber. */
const gable = (c: Ctx, x0: number, x1: number, eaves: number, ridge: number) => {
  const mid = (x0 + x1) / 2;
  poly(c, 'rgba(20,8,6,0.24)', mid, ridge, x1, eaves, mid, eaves);
  line(c, '#4a2c1c', 0.67, x0, eaves, x1, eaves);
  line(c, '#f1d9ad', 0.45, x0, eaves - 0.2, mid, ridge, x1, eaves - 0.2);
};
const door = (c: Ctx, x: number, floor: number) => {
  box(c, '#4a2c1c', x, floor - 6, 3, 6);
  dot(c, '#4a2c1c', x + 1.5, floor - 6, 1.5);
};

/** A goat or a hen, wandering its stretch of the pen. */
const animal = (c: Ctx, hen: boolean, from: number, span: number, f: number, tick: number, seed: number) => {
  const swing = Math.sin(tick / (hen ? 140 : 260) + seed);
  const x = from + (swing + 1) * 0.5 * span;
  const d = Math.cos(tick / (hen ? 140 : 260) + seed) >= 0 ? 1 : -1;
  const peck = Math.sin(tick / 23 + seed * 5) > 0.5 ? 1 : 0;
  if (hen) {
    dot(c, '#f4ead2', x, f - 1.1, 0.8);
    dot(c, '#f4ead2', x + d * 0.7, f - 1.9 + peck, 0.45);
    box(c, '#d8402f', x + d * 0.7 - 0.2, f - 2.6 + peck, 0.4, 0.35);
    line(c, '#c98a2a', 0.2, x, f - 0.5, x, f);
  } else {
    const hide = seed % 2 ? '#e8e0d0' : '#a9805a';
    for (const k of [-1.2, -0.5, 0.6, 1.3]) line(c, '#4a3524', 0.35, x + k, f - 1.5, x + k, f);
    box(c, hide, x - 1.7, f - 3.2, 3.4, 1.9);
    dot(c, hide, x + d * 2.2, f - 3.4 + peck * 1.4, 0.85);
    line(c, '#6b4a2e', 0.25, x + d * 2.2, f - 4 + peck * 1.4, x + d * 1.7, f - 4.9 + peck * 1.4);
    dot(c, '#20150f', x + d * 2.5, f - 3.5 + peck * 1.4, 0.18);
  }
};

const DRAW: Record<WorkKind, (c: Ctx, x: number, f: number, tick: number) => void> = {
  pen(c, x, f, tick) {
    walls(c, '#b98a5a', x, f, 6, 5);
    poly(c, '#c9a24e', x - 0.8, f - 4.8, x + 3, f - 8.5, x + 6.8, f - 4.8);
    box(c, '#3a2418', x + 1.8, f - 2.8, 2.4, 2.8);
    animal(c, false, x + 8.5, 9, f, tick, 1);
    animal(c, false, x + 9.5, 8, f, tick, 4);
    animal(c, true, x + 7.5, 12, f, tick, 2);
    animal(c, true, x + 8, 11, f, tick, 7);
    for (const rail of [2.6, 1.3]) line(c, '#8a5e30', 0.35, x + 6.4, f - rail, x + 22, f - rail);
    for (let k = 7; k <= 22; k += 3) line(c, '#8a5e30', 0.5, x + k, f, x + k, f - 3.2);
  },
  loom(c, x, f, tick) {
    walls(c, '#d8c3a0', x, f, 11, 8);
    poly(c, '#7a5a8a', x - 0.6, f - 7.8, x + 5.5, f - 11, x + 11.6, f - 7.8);
    door(c, x + 1, f);
    // the loom, its shuttle going to and fro
    box(c, '#6b4a2e', x + 5, f - 6, 5, 0.5);
    for (let k = 5.3; k < 10; k += 0.7) line(c, '#f4ead2', 0.2, x + k, f - 5.5, x + k, f - 1);
    box(c, '#c8423a', x + 5, f - 2.6, 5, 1.6);
    box(c, '#3a2418', x + 7 + Math.sin(tick / 9) * 2, f - 3.1, 1.2, 0.5);
  },
  waterwheel(c, x, f, tick) {
    box(c, '#7d838f', x, f - 1.6, 13, 1.6);
    box(c, '#4f8fd8', x + 0.6, f - 1.3, 11.8, 0.9);
    line(c, '#6b4a2e', 0.7, x + 2, f, x + 6.5, f - 7, x + 11, f);
    const turn = tick / 55;
    c.strokeStyle = '#8a5e30';
    c.lineWidth = 0.6;
    for (const r of [5, 3.6]) {
      c.beginPath();
      c.arc(x + 6.5, f - 7, r, 0, Math.PI * 2);
      c.stroke();
    }
    for (let k = 0; k < 8; k++) {
      const a = turn + (k * Math.PI) / 4;
      line(c, '#8a5e30', 0.4, x + 6.5, f - 7, x + 6.5 + Math.cos(a) * 5, f - 7 + Math.sin(a) * 5);
      box(c, '#b86b45', x + 5.8 + Math.cos(a) * 5, f - 7.7 + Math.sin(a) * 5, 1.4, 1.4);
    }
    dot(c, '#3a2418', x + 6.5, f - 7, 0.8);
  },
  glassworks(c, x, f, tick) {
    walls(c, '#b9a08a', x, f, 12, 9, '#8a7462');
    poly(c, '#5a6a72', x - 0.6, f - 8.8, x + 6, f - 12.5, x + 12.6, f - 8.8);
    box(c, '#6b4a3c', x + 9, f - 13, 2, 3);
    smoke(c, x + 10, f - 13.5, tick);
    door(c, x + 1, f);
    box(c, '#bfe8f2', x + 5.4, f - 6, 5, 3.6);
    line(c, '#ffffff', 0.3, x + 5.8, f - 3, x + 7.6, f - 5.6);
    line(c, '#4a2c1c', 0.3, x + 7.9, f - 6, x + 7.9, f - 2.4);
    dot(c, '#ff9d2e', x + 5, f - 1.4, 0.8 + Math.sin(tick / 6) * 0.15);
  },
  press(c, x, f) {
    walls(c, '#e6dfcc', x, f, 13, 10);
    gable(c, x - 0.6, x + 13.6, f - 9.8, f - 13.5);
    poly(c, '#6b3a2e', x - 0.6, f - 9.8, x + 6.5, f - 13.5, x + 13.6, f - 9.8);
    door(c, x + 1.2, f);
    // the press: a screw over a bed, and the printed sheets
    box(c, '#4a2c1c', x + 6, f - 6.5, 0.7, 6.5);
    box(c, '#4a2c1c', x + 11, f - 6.5, 0.7, 6.5);
    box(c, '#4a2c1c', x + 6, f - 7, 5.7, 0.8);
    box(c, '#8a8f9c', x + 8.4, f - 6.4, 0.9, 2.6);
    box(c, '#8a8f9c', x + 7, f - 3.8, 3.7, 0.9);
    box(c, '#fbf7ea', x + 7.3, f - 2.6, 3, 0.4);
    box(c, '#fbf7ea', x + 7.6, f - 1.4, 2.6, 0.4);
  },
  power(c, x, f, tick) {
    walls(c, '#a8644c', x, f, 13, 11, '#7d4636');
    box(c, '#5d626e', x - 0.5, f - 12, 14, 1.2);
    box(c, '#8f4a3a', x + 1.5, f - 19, 2.4, 7);
    smoke(c, x + 2.7, f - 19.5, tick);
    for (const k of [1.2, 5]) box(c, '#ffe58a', x + k, f - 8.5, 2.4, 3);
    door(c, x + 9, f);
    // the pole that takes the current away, and a spark on it
    line(c, '#5a3a24', 0.7, x + 16, f, x + 16, f - 15);
    line(c, '#5a3a24', 0.5, x + 14.4, f - 14, x + 17.6, f - 14);
    line(c, '#2b2b33', 0.25, x + 13, f - 11.6, x + 14.5, f - 14, x + 18, f - 13);
    if (tick % 70 < 6) dot(c, 'rgba(150,220,255,0.9)', x + 17.4, f - 14.4, 0.8);
    poly(c, '#ffd23f', x + 7.6, f - 10, x + 6.2, f - 7, x + 7.2, f - 7, x + 6.6, f - 4.6, x + 8.6, f - 7.8, x + 7.4, f - 7.8, x + 8.4, f - 10);
  },
  // a red-doored shed with a bell, and water butts beside it
  station(c, x, f) {
    walls(c, '#d9c3a8', x, f, 9, 8);
    poly(c, '#b3261e', x - 0.6, f - 7.8, x + 4.5, f - 12, x + 9.6, f - 7.8);
    box(c, '#d8402f', x + 1.4, f - 5.6, 5, 5.6);
    line(c, '#7d1d16', 0.3, x + 3.9, f - 5.6, x + 3.9, f);
    dot(c, '#e2b84e', x + 4.5, f - 9.2, 0.9);
    box(c, '#6b4a2e', x + 9.4, f - 3, 1.8, 3);
    box(c, '#38bdf8', x + 9.6, f - 3.2, 1.4, 0.6);
  },
  // a lean-to over a work bench, with sawn planks stacked
  carpentry(c, x, f) {
    for (const k of [0.4, 7]) box(c, '#6b4a2e', x + k, f - 7.5, 0.7, 7.5);
    poly(c, '#c98a3c', x - 0.6, f - 7, x + 0.4, f - 9.6, x + 8.4, f - 8.6, x + 8.6, f - 7);
    box(c, '#8b6a45', x + 1.4, f - 3, 5, 0.6);
    for (const k of [1.8, 5.4]) box(c, '#6b4a2e', x + k, f - 2.4, 0.5, 2.4);
    for (let k = 0; k < 4; k++) box(c, k % 2 ? '#d9a566' : '#c28a4e', x + 8.4, f - 0.8 - k * 0.8, 3, 0.75);
    line(c, '#565a63', 0.35, x + 2.4, f - 3.4, x + 5, f - 4.6);
  },
  // a log cabin with an axe in the chopping block
  lodge(c, x, f) {
    for (let k = 0; k < 7; k++) {
      box(c, k % 2 ? '#8a5a33' : '#9c6a3e', x, f - k - 1, 8, 0.95);
      dot(c, '#d9a566', x + 0.2, f - k - 0.5, 0.42);
      dot(c, '#d9a566', x + 7.8, f - k - 0.5, 0.42);
    }
    poly(c, '#4d6b3a', x - 0.8, f - 6.8, x + 4, f - 10, x + 8.8, f - 6.8);
    door(c, x + 2.4, f);
    box(c, '#8a5a33', x + 9.2, f - 1.8, 2, 1.8);
    line(c, '#6b4a2e', 0.4, x + 10.2, f - 1.6, x + 11.4, f - 4.4);
    poly(c, '#b9bec9', x + 9.6, f - 2.4, x + 11, f - 1.7, x + 10.4, f - 1.2);
  },
  // a canvas shade, dressed blocks and a rough boulder
  stoneyard(c, x, f) {
    for (const k of [0.4, 6.4]) box(c, '#6b4a2e', x + k, f - 7, 0.6, 7);
    poly(c, '#c9b79a', x - 0.6, f - 6.4, x + 3.6, f - 8.6, x + 7.8, f - 6.4);
    for (const [dx, dy] of [[1.4, 0], [3.8, 0], [2.6, 1.6]]) {
      box(c, '#a6a09a', x + dx, f - 1.6 - dy, 2.2, 1.5);
      box(c, '#c4beb6', x + dx, f - 1.6 - dy, 2.2, 0.35);
    }
    poly(c, '#8f8a86', x + 7.8, f, x + 8.4, f - 2.8, x + 10, f - 3.6, x + 11.4, f - 1.8, x + 11.6, f);
  },
  tent: (c, x, f, tick) => {
    poly(c, '#b08252', x, f, x + 6, f - 10, x + 12, f);
    poly(c, '#3b261a', x + 4.2, f, x + 6, f - 6, x + 7.8, f);
    line(c, '#6b4a2e', 0.35, x + 5, f - 11.2, x + 6, f - 10, x + 7, f - 11.2);
    for (const k of [2.4, 9.4]) line(c, '#7a5533', 0.2, x + k, f - 2.6, x + 6, f - 10);
    dot(c, tick % 20 < 10 ? '#ffb347' : '#ff7a2f', x + 10.6, f - 0.8, 0.8);
  },
  rack: (c, x, f) => {
    for (const k of [0.8, 8.8]) line(c, '#7a5533', 0.6, x + k, f, x + k, f - 9);
    for (const h of [8.5, 5.5]) {
      line(c, '#8b6a45', 0.35, x, f - h, x + 10, f - h);
      for (let k = 2; k < 9; k += 1.6) box(c, h > 6 ? '#c9574a' : '#d9b45a', x + k, f - h, 0.7, 1.8);
    }
    poly(c, '#a5793f', x + 3, f, x + 3.6, f - 2, x + 6.4, f - 2, x + 7, f);
  },
  healer: (c, x, f) => {
    walls(c, '#d9c7a0', x + 1, f, 11, 8);
    poly(c, '#b89a4e', x, f - 7.6, x + 6.5, f - 14, x + 13, f - 7.6);
    for (let k = 1.5; k < 12; k += 1.5) line(c, '#8f7434', 0.15, x + 6.5, f - 13.4, x + k, f - 7.8);
    gable(c, x, x + 13, f - 7.6, f - 14);
    door(c, x + 2.5, f);
    dot(c, '#f7f2e4', x + 9, f - 5, 1.7);
    box(c, '#3f9b48', x + 8.6, f - 6.3, 0.8, 2.6);
    box(c, '#3f9b48', x + 7.7, f - 5.4, 2.6, 0.8);
    for (let k = 6.5; k < 12; k += 1.4) dot(c, '#6fae5a', x + k, f - 7.2, 0.45);
  },
  granary: (c, x, f) => {
    for (const k of [1.6, 4.6, 7.6]) box(c, '#6b4a2e', x + k, f - 3, 0.9, 3);
    walls(c, '#c79a62', x + 1, f - 3, 8, 10);
    for (let h = 5; h < 13; h += 2) line(c, '#8b6338', 0.25, x + 1, f - h, x + 9, f - h);
    poly(c, '#a8633a', x, f - 13, x + 5, f - 17, x + 10, f - 13);
    box(c, '#4a2c1c', x + 3.8, f - 9, 2.4, 3);
    poly(c, '#e0c27a', x + 6.6, f, x + 7.8, f - 2.2, x + 9.4, f);
  },
  potter: (c, x, f, tick) => {
    for (const k of [0.6, 8]) box(c, '#7a5533', x + k, f - 8, 0.8, 8);
    poly(c, '#b86b45', x - 0.4, f - 7.4, x + 1, f - 10, x + 9, f - 10, x + 10, f - 7.4);
    poly(c, '#9c5236', x + 9, f, x + 9.3, f - 5, x + 11.4, f - 7.5, x + 13.6, f - 5, x + 14, f);
    box(c, tick % 24 < 12 ? '#ff9b3d' : '#ffb84d', x + 10.4, f - 2.6, 2, 2);
    smoke(c, x + 11.4, f - 8.2, tick);
    box(c, '#8b6a45', x + 1.4, f - 3, 6.6, 0.5);
    jar(c, '#c7784f', x + 2.6, f - 3);
    jar(c, '#d99a68', x + 5, f - 3);
    jar(c, '#a85c40', x + 7, f);
  },
  bakery: (c, x, f, tick) => {
    walls(c, '#d8b48a', x, f, 8, 9, '#b08c66');
    poly(c, '#8f4a3a', x - 0.6, f - 8.8, x + 4, f - 13, x + 8.6, f - 8.8);
    door(c, x + 1.4, f);
    c.fillStyle = '#b9774f';
    c.beginPath();
    c.arc(x + 10.4, f - 1, 2.8, Math.PI, 0);
    c.fill();
    box(c, '#b9774f', x + 7.6, f - 1.2, 5.6, 1.2);
    c.fillStyle = tick % 30 < 15 ? '#ff8a33' : '#ffb04a';
    c.beginPath();
    c.arc(x + 10.4, f - 0.9, 1.3, Math.PI, 0);
    c.fill();
    smoke(c, x + 10.4, f - 4, tick);
    for (const k of [5.2, 6.6]) dot(c, '#e3a85a', x + k, f - 5.2, 0.6);
  },
  market: (c, x, f) => {
    for (const k of [0.5, 7.6, 14.8]) box(c, '#7a5533', x + k, f - 10, 0.7, 10);
    for (let k = 0; k < 16; k += 2) {
      const stripe = (k / 2) % 2 ? '#f1e3c4' : k < 8 ? '#c2483f' : '#2f7d8c';
      box(c, stripe, x + k, f - 11.6, 2, 2.4);
      dot(c, stripe, x + k + 1, f - 9.2, 1);
    }
    box(c, '#9c7248', x + 1.4, f - 3.6, 5.8, 3.6);
    box(c, '#9c7248', x + 8.8, f - 3.6, 5.8, 3.6);
    for (let k = 2; k < 7; k += 1.3) dot(c, '#e2703a', x + k, f - 4.1, 0.65);
    for (let k = 9.4; k < 14.4; k += 1.3) dot(c, '#7fae4c', x + k, f - 4.1, 0.65);
  },
  smithy: (c, x, f, tick) => {
    walls(c, '#8f8a86', x, f, 9, 10, '#6d6965');
    poly(c, '#4c4550', x - 0.6, f - 9.8, x + 1.4, f - 13.6, x + 8, f - 13.6, x + 10, f - 9.8);
    box(c, '#5c544f', x + 6.6, f - 14, 1.8, 3);
    smoke(c, x + 7.5, f - 14.4, tick);
    box(c, '#2b2226', x + 1.4, f - 6, 5, 6);
    box(c, tick % 16 < 8 ? '#ff7a2f' : '#ffb347', x + 2.2, f - 2.4, 3.4, 1.6);
    box(c, '#6b4a2e', x + 11.4, f - 2, 2, 2);
    poly(c, '#3d4048', x + 10, f - 3.6, x + 14.6, f - 3.6, x + 13.4, f - 2, x + 11.4, f - 2);
    line(c, '#8b6a45', 0.35, x + 12.4, f - 3.6, x + 14, f - 6.4);
    box(c, '#565a63', x + 13.3, f - 7, 1.6, 1);
  },
  school: (c, x, f) => {
    box(c, '#cfc6b4', x, f - 1, 15, 1);
    walls(c, '#e6ddc8', x + 1, f - 1, 13, 10, '#c6bba2');
    for (const k of [1.4, 4.6, 9.4, 12.6]) {
      box(c, '#f5efdf', x + k, f - 11, 1.1, 10);
      box(c, '#b9ad92', x + k - 0.25, f - 11.3, 1.6, 0.5);
    }
    poly(c, '#b4553f', x, f - 11, x + 7.5, f - 16, x + 15, f - 11);
    box(c, '#8a6f4a', x + 6, f - 14, 3, 1.8);
    for (let k = 0; k < 3; k++) line(c, '#4a3a24', 0.2, x + 6.4, f - 13.6 + k * 0.5, x + 8.6, f - 13.6 + k * 0.5);
    door(c, x + 6, f - 1);
  },
  factory: (c, x, f, tick) => {
    // two tall stacks behind a long brick shed with a saw-tooth roof
    for (const k of [13.5, 17]) {
      box(c, '#8e4636', x + k, f - 22, 2, 14);
      box(c, '#3b2a2a', x + k - 0.33, f - 22.67, 2.67, 1);
      smoke(c, x + k + 1, f - 23.5, tick + k * 17);
    }
    walls(c, '#a9523f', x, f, 20, 9, '#7f3a2c');
    for (let k = 0; k < 20; k += 5) {
      poly(c, '#4c4a55', x + k, f - 9, x + k + 3.67, f - 13, x + k + 5, f - 9);
      line(c, '#9fc3d8', 0.67, x + k + 3.7, f - 12.6, x + k + 4.8, f - 9.4);
    }
    door(c, x + 8.5, f);
  },
  tower: (c, x, f, tick) => {
    poly(c, '#8d8891', x + 1, f, x + 1.8, f - 19, x + 6.2, f - 19, x + 7, f);
    for (let h = 2; h < 19; h += 2) line(c, '#6c6772', 0.18, x + 1.4, f - h, x + 6.6, f - h);
    box(c, '#6b4a2e', x, f - 20, 8, 1.2);
    for (const k of [0.3, 7]) box(c, '#6b4a2e', x + k, f - 23, 0.7, 3);
    poly(c, '#4c4550', x - 0.6, f - 23, x + 4, f - 26, x + 8.6, f - 23);
    door(c, x + 2.5, f);
    box(c, '#2b2226', x + 3.4, f - 14, 1.2, 2);
    line(c, '#6b4a2e', 0.25, x + 4, f - 26, x + 4, f - 29);
    poly(c, '#d24b3f', x + 4, f - 29, x + 7 + Math.sin(tick / 12) * 0.4, f - 28.2, x + 4, f - 27.4);
  },
};

/** Courses of tiles down a gable roof, so it reads as laid and not as one sheet. */
const tiles = (c: Ctx, x0: number, x1: number, eaves: number, ridge: number) => {
  const mid = (x0 + x1) / 2;
  for (let y = eaves - 1; y > ridge + 0.6; y -= 1.1) {
    const half = ((x1 - x0) / 2) * ((y - ridge) / (eaves - ridge));
    line(c, 'rgba(40,18,14,0.4)', 0.16, mid - half, y, mid + half, y);
    for (let x = mid - half + 0.7 + (Math.round(y) % 2) * 0.6; x < mid + half; x += 1.4) line(c, 'rgba(40,18,14,0.3)', 0.12, x, y, x, y - 1);
  }
  line(c, 'rgba(255,230,190,0.55)', 0.3, x0, eaves, mid, ridge, x1, eaves);
};
/** A framed window: dark by day, lamp-lit with a soft spill of light at night. */
const pane = (c: Ctx, x: number, y: number, lit: boolean) => {
  if (lit) dot(c, 'rgba(255,190,90,0.18)', x + 0.9, y + 1, 2.6);
  box(c, '#4a2c1c', x - 0.25, y - 0.25, 2.3, 2.5);
  box(c, lit ? '#ffd27a' : '#2b3550', x, y, 1.8, 2);
  box(c, '#4a2c1c', x + 0.82, y, 0.16, 2);
  box(c, '#4a2c1c', x, y + 0.92, 1.8, 0.16);
  box(c, '#c9b79a', x - 0.5, y + 2.2, 2.8, 0.35);
};

/** What finishes each building off: tiles, windows, and the odds and ends of the trade kept there. */
const TRIM: Partial<Record<WorkKind, (c: Ctx, x: number, f: number, night: boolean) => void>> = {
  healer: (c, x, f, night) => {
    pane(c, x + 7.8, f - 3.6, night);
    for (const k of [11.2, 12.6]) {
      box(c, '#b86b45', x + k, f - 1, 0.9, 1);
      dot(c, '#5fa85a', x + k + 0.45, f - 1.4, 0.65);
    }
  },
  granary: (c, x, f) => {
    tiles(c, x, x + 10, f - 13, f - 17);
    gable(c, x, x + 10, f - 13, f - 17);
    for (const k of [-0.2, 1]) line(c, '#8b6a45', 0.22, x + k, f, x + k + 2.6, f - 6.5);
    for (let k = 1; k < 6; k++) line(c, '#8b6a45', 0.2, x - 0.2 + k * 0.45, f - k * 1.05, x + 1 + k * 0.45, f - k * 1.05);
  },
  bakery: (c, x, f, night) => {
    tiles(c, x - 0.6, x + 8.6, f - 8.8, f - 13);
    gable(c, x - 0.6, x + 8.6, f - 8.8, f - 13);
    pane(c, x + 5.2, f - 4.2, night);
  },
  market: (c, x, f, night) => {
    for (const k of [4, 11.6]) {
      line(c, '#4a3a24', 0.15, x + k, f - 9, x + k, f - 7.8);
      if (night) dot(c, 'rgba(255,190,90,0.22)', x + k, f - 7.2, 2.2);
      box(c, night ? '#ffd27a' : '#8a6f4a', x + k - 0.45, f - 7.8, 0.9, 1.1);
    }
  },
  smithy: (c, x, f, night) => {
    pane(c, x + 6.8, f - 7.4, night);
    for (let k = 0; k < 3; k++) line(c, '#565a63', 0.3, x + 9.6 + k * 0.7, f - 9, x + 9.6 + k * 0.7, f - 6.6);
    box(c, '#6b4a2e', x + 9.2, f - 9.4, 2.6, 0.4);
  },
  school: (c, x, f, night) => {
    tiles(c, x, x + 15, f - 11, f - 16);
    gable(c, x, x + 15, f - 11, f - 16);
    pane(c, x + 2.6, f - 7.6, night);
    pane(c, x + 10.6, f - 7.6, night);
  },
  factory: (c, x, f, night) => {
    for (const k of [1.6, 5, 13, 16.4]) pane(c, x + k, f - 6, night);
  },
  tower: (c, x, f, night) => {
    gable(c, x - 0.6, x + 8.6, f - 23, f - 26);
    poly(c, 'rgba(20,12,8,0.22)', x + 4.6, f, x + 4.4, f - 19, x + 6.2, f - 19, x + 7, f);
    pane(c, x + 3.1, f - 10, night);
    if (night) dot(c, 'rgba(255,190,90,0.25)', x + 4, f - 21.5, 3.4);
    dot(c, night ? '#ffd27a' : '#8a6f4a', x + 4, f - 21.5, 0.8);
  },
};
/** Built of walls, so it stands on a footing of laid stones. */
const FOOTED: ReadonlySet<WorkKind> = new Set(['healer', 'potter', 'bakery', 'smithy', 'school', 'tower', 'factory']);

/** Keep the paint to open air, so that walls, trees and heaps stay in front of the building. */
function behindTheWorld(c: Ctx, grid: Grid, w: Work): void {
  const { wide, tall } = WORKS[w.kind];
  c.beginPath();
  // a margin all round for eaves, flags and smoke
  for (let y = Math.max(0, w.floor - tall - 10); y < w.floor; y++) {
    let from = -1;
    for (let x = Math.max(0, w.x - 2); x <= Math.min(grid.width, w.x + wide + 4); x++) {
      const open = x < grid.width && x < w.x + wide + 4 && grid.type[y * grid.width + x] === MAT.EMPTY;
      if (open && from < 0) from = x;
      else if (!open && from >= 0) {
        c.rect(from, y, x - from, 1);
        from = -1;
      }
    }
  }
  c.clip();
}

/** A building going up shows from the ground, inside its scaffolding. */
function one(c: Ctx, grid: Grid, w: Work, tick: number): void {
  const spec = WORKS[w.kind];
  c.save();
  behindTheWorld(c, grid, w);
  if (w.done < 1) {
    c.beginPath();
    c.rect(w.x - 1, w.floor - spec.tall * w.done - 0.2, spec.wide + 2, spec.tall * w.done + 0.2);
    c.clip();
  }
  box(c, 'rgba(20,12,8,0.28)', w.x - 0.8, w.floor - 0.5, spec.wide + 1.6, 0.5);
  DRAW[w.kind](c, w.x, w.floor, tick);
  if (FOOTED.has(w.kind)) {
    const wide = w.kind === 'healer' ? 11 : w.kind === 'tower' ? 6 : w.kind === 'school' || w.kind === 'factory' ? spec.wide : 8;
    const from = w.x + (w.kind === 'healer' || w.kind === 'tower' ? 1 : 0);
    for (let k = 0; k < wide; k += 1.5) box(c, (k / 1.5) % 2 ? '#8f8a86' : '#a6a09a', from + k, w.floor - 0.8, 1.35, 0.8);
  }
  TRIM[w.kind]?.(c, w.x, w.floor, isNight(tick));
  const hurt = w.hurt ?? 0;
  if (hurt > 0) {
    for (let k = 0; k < Math.ceil(hurt * 9); k++) {
      const hx = w.x + 1 + ((k * 5.3) % (spec.wide - 2));
      const hy = w.floor - 2 - ((k * 3.7) % (spec.tall - 4));
      // a scorch with a ragged break in the middle of it
      box(c, 'rgba(30,18,12,0.34)', hx - 1, hy - 0.67, 2.33, 1.67);
      line(c, '#1c100c', 0.4, hx - 0.67, hy - 0.67, hx + 0.33, hy + 0.2, hx, hy + 1);
    }
  }
  c.restore();
  if (w.done < 1 || (w.hurt ?? 0) > 0) {
    const top = w.floor - spec.tall;
    for (const x of [w.x - 0.4, w.x + spec.wide + 0.4]) line(c, '#c8a46a', 0.35, x, w.floor, x, top);
    for (let y = w.floor - 4; y >= top; y -= 4) line(c, '#c8a46a', 0.3, w.x - 0.8, y, w.x + spec.wide + 0.8, y);
  }
}

/** From the iron age the village rebuilds its public houses in two floors, with steam in three. */
type Grand = (c: Ctx, x: number, f: number, w: number, tick: number, steam: boolean) => void;

const chimney = (c: Ctx, x: number, top: number, tall: number, tick: number) => {
  box(c, '#8a4a3c', x, top - tall, 2.2, tall);
  box(c, '#5f342a', x - 0.3, top - tall - 0.7, 2.8, 0.9);
  smoke(c, x + 1, top - tall - 1.5, tick);
};
const awning = (c: Ctx, x: number, y: number, w: number, colour: string) => {
  for (let k = 0; k < w; k += 2) {
    box(c, k % 4 ? '#f4ead2' : colour, x + k, y, Math.min(2, w - k), 2);
    dot(c, k % 4 ? '#f4ead2' : colour, x + k + 1, y + 2, 0.9);
  }
};

/**
 * From the iron age on each public building has a shape of its own, so that none of them can be
 * taken for somebody's house.
 */
const GRAND: Partial<Record<WorkKind, Grand>> = {
  // a white hospital: two wards of tall windows either side of a raised middle that carries the
  // red cross, a canopy over glass doors, and a red lamp that burns all night
  healer(c, x, f, w, tick, steam) {
    const lit = isNight(tick);
    const h = steam ? 14 : 11.5;
    const mid = x + w / 2;
    walls(c, '#f3f1ea', x - 1, f, w + 2, h);
    box(c, '#b9c2cc', x - 1.6, f - h - 0.9, w + 3.2, 1); // parapet
    box(c, '#b9c2cc', x - 1, f - h / 2 - 0.5, w + 2, 0.45); // the line between floors
    box(c, '#9aa3ae', x - 1.4, f - 0.9, w + 2.8, 0.9); // plinth
    const window = (wx: number, wy: number, tall: number) => {
      box(c, '#5f7f9c', wx - 0.25, wy - 0.25, 2.3, tall + 0.5);
      box(c, lit ? '#ffd98a' : '#9fd2ee', wx, wy, 1.8, tall);
      box(c, '#f3f1ea', wx + 0.8, wy, 0.2, tall);
      box(c, '#b9c2cc', wx - 0.45, wy + tall + 0.25, 2.7, 0.35);
    };
    for (const wx of [x, x + w - 1.8]) {
      window(wx, f - h + 1.3, 2.8);
      window(wx, f - 4.6, 2.8);
    }
    // the middle stands a little proud and higher than the wards
    box(c, '#ffffff', mid - 3.6, f - h - 3.2, 7.2, h + 2.3);
    box(c, '#dfe3e8', mid + 2.9, f - h - 3.2, 0.7, h + 2.3);
    poly(c, '#c0463a', mid - 4.2, f - h - 3.2, mid, f - h - 6, mid + 4.2, f - h - 3.2);
    dot(c, '#ffffff', mid, f - h - 0.6, 2.3);
    box(c, '#d8402f', mid - 0.55, f - h - 2.4, 1.1, 3.6);
    box(c, '#d8402f', mid - 1.8, f - h - 1.15, 3.6, 1.1);
    if (steam) for (const wx of [mid - 2.6, mid + 0.8]) window(wx, f - 9.2, 2);
    // the way in
    box(c, '#2f6f5e', mid - 3.4, f - 6.4, 6.8, 0.9);
    for (const px of [mid - 3, mid + 2.6]) box(c, '#8b929c', px, f - 5.5, 0.4, 4.6);
    box(c, '#5f7f9c', mid - 2.2, f - 5.3, 4.4, 4.4);
    box(c, lit ? '#ffe6ac' : '#b7def2', mid - 1.9, f - 5, 3.8, 4.1);
    box(c, '#5f7f9c', mid - 0.12, f - 5, 0.24, 4.1);
    box(c, '#c9ced6', mid - 3.2, f - 0.9, 6.4, 0.45);
    box(c, '#c9ced6', mid - 3.8, f - 0.45, 7.6, 0.45);
    if (lit) dot(c, 'rgba(255,90,80,0.28)', mid, f - 7.4, 2.2);
    dot(c, lit ? '#ff6a5a' : '#c0463a', mid, f - 7.4, 0.6);
    // clipped shrubs at the corners
    for (const bx of [x - 1.9, x + w + 1.9]) {
      dot(c, '#3f8a4a', bx, f - 1.2, 1.3);
      dot(c, '#57a760', bx - 0.3, f - 1.6, 0.6);
    }
  },
  // a round brick kiln with its chimney, and the jars set out beside it
  potter(c, x, f, w, tick) {
    chimney(c, x + 4, f - 8, 9, tick);
    poly(c, '#b8643f', x, f, x, f - 6, x + 1.4, f - 9.4, x + 5, f - 11, x + 8.6, f - 9.4, x + 10, f - 6, x + 10, f);
    for (let r = 2; r < 10; r += 2) line(c, '#8f4a2e', 0.25, x + 0.4, f - r, x + 9.6, f - r);
    dot(c, '#2b1c14', x + 5, f - 3, 2.2);
    dot(c, '#ff8a2a', x + 5, f - 2.6, 1.3 + Math.sin(tick / 7) * 0.2);
    for (const [dx, r] of [[11.6, 1.5], [13.2, 1], [12.4, 0.9]] as const) {
      const dy = r === 0.9 ? 3.6 : r;
      dot(c, '#c7784f', x + dx, f - dy, r);
      box(c, '#8f4a2e', x + dx - r * 0.4, f - dy - r - 0.5, r * 0.8, 0.7);
    }
    line(c, '#6b4a2e', 0.5, x + 10.2, f - 7, x + w, f - 7);
  },
  // a low shop with a giant loaf on its roof and the oven glowing in the window
  bakery(c, x, f, w, tick) {
    walls(c, '#e9c98f', x, f, w, 9);
    box(c, '#9a6a3a', x - 0.6, f - 10, w + 1.2, 1.2);
    chimney(c, x + w - 3, f - 10, 5, tick);
    dot(c, '#b97a32', x + 3.2, f - 12, 2.2);
    box(c, '#b97a32', x + 3.2, f - 14.2, 5, 4.4);
    dot(c, '#b97a32', x + 8.2, f - 12, 2.2);
    for (const k of [3.6, 5.6, 7.6]) line(c, '#f3d9a0', 0.6, x + k - 0.6, f - 13.4, x + k + 0.6, f - 11.2);
    awning(c, x, f - 8.4, w, '#d8602f');
    box(c, '#3a2418', x + 1, f - 5, 6, 4);
    dot(c, '#ff9d2e', x + 4, f - 2.4, 1.3 + Math.sin(tick / 6) * 0.2);
    door(c, x + w - 4.5, f);
  },
  // an open hall on posts under a long striped roof, with full stalls
  market(c, x, f, w) {
    for (let k = 0.3; k < w; k += (w - 1.2) / 3) box(c, '#7a5533', x + k, f - 9, 0.7, 9);
    for (let k = 0; k < 8; k++) {
      const at = (i: number) => x - 1 + ((w + 2) * i) / 8;
      const up = (i: number) => x + 2 + ((w - 4) * i) / 8;
      poly(c, k % 2 ? '#f4ead2' : '#3f7d6b', at(k), f - 8.6, up(k), f - 12, up(k + 1), f - 12, at(k + 1), f - 8.6);
      dot(c, k % 2 ? '#f4ead2' : '#3f7d6b', (at(k) + at(k + 1)) / 2, f - 8.6, (w + 2) / 16);
    }
    for (const [i, fruit] of ['#e0483a', '#f2a62b', '#7fae4c'].entries()) {
      const sx = x + 1.4 + i * ((w - 2) / 3);
      box(c, '#a5793f', sx, f - 3, 3.6, 3);
      for (let k = 0; k < 4; k++) dot(c, fruit, sx + 0.5 + k * 0.85, f - 3.3, 0.6);
      dot(c, fruit, sx + 1.4, f - 4.1, 0.6);
      dot(c, fruit, sx + 2.3, f - 4.1, 0.6);
    }
  },
  // an open forge: glowing hearth under a slanted iron roof, and the anvil out front
  smithy(c, x, f, w, tick) {
    box(c, '#2f2a2e', x, f - 9, w, 9);
    box(c, '#5d626e', x, f - 9, 1, 9);
    box(c, '#5d626e', x + w - 1, f - 9, 1, 9);
    chimney(c, x + 2.5, f - 10, 8, tick);
    poly(c, '#596070', x - 1, f - 8.6, x - 1, f - 12.5, x + w + 1, f - 10, x + w + 1, f - 8.6);
    box(c, '#8a4a3c', x + 1.5, f - 4.5, 4.5, 4.5);
    dot(c, '#ff7a1a', x + 3.7, f - 4.6, 1.5 + Math.sin(tick / 5) * 0.25);
    dot(c, '#ffe07a', x + 3.7, f - 4.6, 0.6);
    box(c, '#6b4a2e', x + 9, f - 2, 2.4, 2);
    poly(c, '#b9bec9', x + 7.4, f - 3.8, x + 12.6, f - 3.8, x + 11.4, f - 2.8, x + 11, f - 2, x + 9.4, f - 2, x + 9, f - 2.8);
    if (tick % 60 < 12) for (const [dx, dy] of [[-1, -1.4], [0.4, -2], [1.6, -1]]) dot(c, '#ffd166', x + 10 + dx, f - 4 + dy, 0.3);
  },
  // columns, a pediment with an open book, and a bell cupola above
  school(c, x, f, w) {
    box(c, '#c9c3b4', x - 1, f - 1.4, w + 2, 1.4);
    box(c, '#e6dfcc', x + 0.5, f - 10, w - 1, 8.6);
    door(c, x + w / 2 - 1.5, f - 1.4);
    for (let k = 0; k < 4; k++) {
      const px = x + 1 + (k * (w - 3.4)) / 3;
      box(c, '#fbf7ea', px, f - 10, 1.4, 8.6);
      box(c, '#c9c3b4', px - 0.3, f - 10, 2, 0.6);
    }
    box(c, '#c9c3b4', x - 0.6, f - 11.2, w + 1.2, 1.2);
    poly(c, '#35699c', x - 0.6, f - 11.2, x + w / 2, f - 16, x + w + 0.6, f - 11.2);
    poly(c, '#fbf7ea', x + w / 2 - 2.4, f - 12, x + w / 2, f - 12.8, x + w / 2 + 2.4, f - 12, x + w / 2 + 2.4, f - 13.6, x + w / 2, f - 14.2, x + w / 2 - 2.4, f - 13.6);
    box(c, '#fbf7ea', x + w / 2 - 1.6, f - 19, 0.6, 3.6);
    box(c, '#fbf7ea', x + w / 2 + 1, f - 19, 0.6, 3.6);
    dot(c, '#e2b84e', x + w / 2, f - 17.2, 0.9);
    poly(c, '#35699c', x + w / 2 - 2.2, f - 19, x + w / 2, f - 21.5, x + w / 2 + 2.2, f - 19);
  },
};

export function drawWorks(c: Ctx, grid: Grid, store: Store, tick: number, sx: number, sy: number): void {
  if (!store.works?.length) return;
  c.save();
  c.scale(sx, sy);
  c.textAlign = 'center';
  c.font = 'bold 2.6px sans-serif';
  const age = AGES.indexOf(ageOf(store));
  const iron = AGES.indexOf('Iron age');
  for (const w of store.works) {
    if (w.done >= 1) addLight(w.x + WORKS[w.kind].wide / 2, w.floor - 4, 12, w.kind === 'smithy' || w.kind === 'potter' || w.kind === 'bakery' ? 0.2 : 0.06);
    if (age >= iron && w.done >= 1 && !w.hurt && GRAND[w.kind]) GRAND[w.kind]!(c, w.x, w.floor, WORKS[w.kind].wide, tick, age > iron);
    else one(c, grid, w, tick);
  }
  // names under their feet, dropped a line where neighbours would run into each other
  const ends = [-Infinity, -Infinity, -Infinity];
  for (const w of [...store.works].sort((p, q) => p.x + WORKS[p.kind].wide / 2 - q.x - WORKS[q.kind].wide / 2)) {
    const { wide } = WORKS[w.kind];
    // from the iron age the healer's hut is a hospital, and is called one
    const ar = w.kind === 'healer' && age >= iron && w.done >= 1 ? 'المستشفى' : WORKS[w.kind].ar;
    const mid = w.x + wide / 2;
    const half = c.measureText(ar).width / 2;
    let row = ends.findIndex((end) => mid - half > end + 1);
    if (row < 0) row = 0;
    ends[row] = mid + half;
    c.fillStyle = 'rgba(255,244,214,0.92)';
    c.fillText(ar, mid, w.floor + 4 + row * 3.2);
  }
  c.restore();
}
