/** How each public building looks, in cell units, standing on its floor row. */
import { MAT } from '../types/sandbox';
import type { Grid } from './grid';
import type { Store } from './humanTown';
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
};
const door = (c: Ctx, x: number, floor: number) => {
  box(c, '#4a2c1c', x, floor - 6, 3, 6);
  dot(c, '#4a2c1c', x + 1.5, floor - 6, 1.5);
};

const DRAW: Record<WorkKind, (c: Ctx, x: number, f: number, tick: number) => void> = {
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
  if (w.back) c.globalAlpha = 0.85;
  DRAW[w.kind](c, w.x, w.floor, tick);
  c.restore();
  if (w.done < 1) {
    const top = w.floor - spec.tall;
    for (const x of [w.x - 0.4, w.x + spec.wide + 0.4]) line(c, '#c8a46a', 0.35, x, w.floor, x, top);
    for (let y = w.floor - 4; y >= top; y -= 4) line(c, '#c8a46a', 0.3, w.x - 0.8, y, w.x + spec.wide + 0.8, y);
  }
}

export function drawWorks(c: Ctx, grid: Grid, store: Store, tick: number, sx: number, sy: number): void {
  if (!store.works?.length) return;
  c.save();
  c.scale(sx, sy);
  c.textAlign = 'center';
  c.font = 'bold 2.6px sans-serif';
  for (const w of store.works) one(c, grid, w, tick);
  // names under their feet, dropped a line where neighbours would run into each other
  const ends = [-Infinity, -Infinity, -Infinity];
  for (const w of [...store.works].sort((p, q) => p.x + WORKS[p.kind].wide / 2 - q.x - WORKS[q.kind].wide / 2)) {
    const { ar, wide } = WORKS[w.kind];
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
