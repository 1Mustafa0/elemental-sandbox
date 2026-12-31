import type { Grid } from './grid';
import type { Entity } from '../types/sandbox';
import { inColumn, isDrink } from './humanGround';

/** A bucket on a rope, for whoever is fetching water from well below their feet. */
export function drawRopes(c: CanvasRenderingContext2D, grid: Grid, entities: Entity[], tick: number, sx: number, sy: number): void {
  for (const e of entities) {
    const b = e.body;
    if (!b || b.kind !== 'human' || !b.alive || b.goal !== 'drink' || b.to === undefined) continue;
    const x = Math.round(e.x);
    const y = Math.round(e.y);
    if (Math.abs(b.to - x) > 5) continue;
    let water = -1;
    for (let r = 0; r <= 5 && water < 0; r++) {
      water = inColumn(grid, b.to + r, y, isDrink);
      if (water < 0) water = inColumn(grid, b.to - r, y, isDrink);
    }
    if (water < 0) continue;
    const wx = (water % grid.width) + 0.5;
    const wy = Math.floor(water / grid.width);
    const floor = y + 6;
    // shallow water is simply scooped up
    if (wy <= floor + 2) continue;
    const hand = { x: e.x + (wx > e.x ? 2 : -2), y: e.y - 1 };
    // down to the water and hauled up again
    const t = (tick % 90) / 90;
    const down = t < 0.35 ? t / 0.35 : t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
    const by = floor - 1 + (wy - floor + 1) * down;
    c.save();
    c.scale(sx, sy);
    c.strokeStyle = '#d9b98a';
    c.lineWidth = 0.3;
    c.beginPath();
    c.moveTo(hand.x, hand.y);
    c.lineTo(wx, floor - 1);
    c.lineTo(wx, by - 1.6);
    c.stroke();
    c.lineWidth = 0.25;
    c.beginPath();
    c.arc(wx, by - 0.4, 1.2, Math.PI, Math.PI * 2);
    c.stroke();
    c.fillStyle = '#8a5e30';
    c.beginPath();
    c.moveTo(wx - 1.3, by - 0.5);
    c.lineTo(wx + 1.3, by - 0.5);
    c.lineTo(wx + 0.9, by + 1.4);
    c.lineTo(wx - 0.9, by + 1.4);
    c.fill();
    c.fillStyle = t >= 0.45 ? '#4aa3ff' : '#4a3018';
    c.fillRect(wx - 1.1, by - 0.5, 2.2, 0.45);
    c.restore();
  }
}
