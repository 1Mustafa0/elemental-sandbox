import React, { useMemo } from 'react';
import { TOOLBOX_MATERIALS } from '../data/materials';
import { MatId } from '../types/sandbox';

type RGB = [number, number, number];
const INK = '#14172a';
const N = 16; // 16x16 pixel grid on a 48 box
const P = 3;

const MATTER: Record<string, { kind: 'powder' | 'solid' | 'liquid' | 'gas' | 'flame'; look?: string }> = {
  sand: { kind: 'powder' }, salt: { kind: 'powder', look: 'crystal' }, gravel: { kind: 'powder', look: 'chunky' },
  ash: { kind: 'powder' }, silicon: { kind: 'powder', look: 'crystal' }, concrete: { kind: 'powder' },
  snow: { kind: 'powder', look: 'crystal' }, sawdust: { kind: 'powder' }, coal: { kind: 'powder', look: 'chunky' },
  gunpowder: { kind: 'powder' }, thermite: { kind: 'powder', look: 'spark' }, soil: { kind: 'powder', look: 'chunky' },
  water: { kind: 'liquid' }, salt_water: { kind: 'liquid' }, mercury: { kind: 'liquid', look: 'metal' },
  acid: { kind: 'liquid', look: 'bubbles' }, liquid_nitrogen: { kind: 'liquid', look: 'frost' },
  oil: { kind: 'liquid' }, paraffin: { kind: 'liquid' }, petrol: { kind: 'liquid' }, lava: { kind: 'liquid', look: 'glow' },
  wall: { kind: 'solid', look: 'brick' }, indestructible: { kind: 'solid', look: 'bolted' },
  metal: { kind: 'solid', look: 'steel' }, copper: { kind: 'solid', look: 'metal' }, gallium: { kind: 'solid', look: 'metal' },
  magnesium: { kind: 'solid', look: 'metal' }, glass: { kind: 'solid', look: 'glass' }, ice: { kind: 'solid', look: 'glass' },
  aerogel: { kind: 'solid', look: 'glass' }, diamond: { kind: 'solid', look: 'gem' }, stone: { kind: 'solid', look: 'chunky' },
  wood: { kind: 'solid', look: 'grain' }, wax: { kind: 'solid' },
  steam: { kind: 'gas' }, nitrogen_gas: { kind: 'gas' }, propane: { kind: 'gas' }, hydrogen: { kind: 'gas' },
  fire: { kind: 'flame' }, blue_fire: { kind: 'flame' },
};

const BY_ID = new Map<number, { key: string; color: RGB; variance: number }>();
for (const m of TOOLBOX_MATERIALS as any[]) {
  if (MATTER[m.key] && m.color) BY_ID.set(m.id, { key: m.key, color: m.color, variance: m.variance ?? 8 });
}
export const hasMatterIcon = (id: unknown) => typeof id === 'number' && BY_ID.has(id);

const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const shade = (c: RGB, f: number): RGB =>
  f >= 0 ? [clamp(c[0] + (255 - c[0]) * f), clamp(c[1] + (255 - c[1]) * f), clamp(c[2] + (255 - c[2]) * f)]
         : [clamp(c[0] * (1 + f)), clamp(c[1] * (1 + f)), clamp(c[2] * (1 + f))];
const css = (c: RGB, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const rngOf = (seed: string) => {
  let s = 2166136261;
  for (let i = 0; i < seed.length; i++) s = Math.imul(s ^ seed.charCodeAt(i), 16777619);
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) >>> 0) / 4294967296);
};

type Cell = { x: number; y: number; c: string };

function outline(cells: Map<string, Cell>): Cell[] {
  const out: Cell[] = [];
  const seen = new Set<string>();
  cells.forEach((cell) => {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cell.x + dx, y = cell.y + dy, k = x + ',' + y;
      if (!cells.has(k) && !seen.has(k) && x >= 0 && y >= 0 && x < N && y < N) {
        seen.add(k);
        out.push({ x, y, c: INK });
      }
    }
  });
  return out;
}

function build(key: string, base: RGB, variance: number): { cells: Cell[]; extra?: Cell[] } {
  const spec = MATTER[key];
  const rnd = rngOf(key);
  const cells = new Map<string, Cell>();
  const extra = new Map<string, Cell>();
  let target = cells;
  const put = (x: number, y: number, c: RGB, a = 1) => {
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    target.set(x + ',' + y, { x, y, c: css(c, a) });
  };
  const jit = (c: RGB, k = variance / 255 * 1.4): RGB => shade(c, (rnd() - 0.5) * k * 2);
  const look = spec.look;

  if (spec.kind === 'powder') {
    const rows = 9;
    for (let r = 0; r < rows; r++) {
      const y = 14 - (rows - 1 - r);
      const half = Math.min(7, 1 + Math.floor(r * 0.9));
      for (let x = 8 - half; x <= 7 + half; x++) {
        const edgeL = x < 8 - half + 2, edgeR = x > 7 + half - 2;
        let c = jit(base);
        if (r < 2 || (edgeL && r < rows - 2)) c = shade(c, 0.28);
        else if (edgeR || y === 14) c = shade(c, -0.22);
        if (look === 'chunky' && rnd() < 0.18) c = shade(c, rnd() < 0.5 ? -0.35 : 0.3);
        if (look === 'crystal' && rnd() < 0.14) c = [255, 255, 255];
        put(x, y, c);
      }
    }
    target = extra;
    for (let i = 0; i < 4; i++) put(3 + Math.floor(rnd() * 10), 1 + Math.floor(rnd() * 3), jit(shade(base, 0.1)));
    if (look === 'spark') for (let i = 0; i < 5; i++) put(2 + Math.floor(rnd() * 12), 2 + Math.floor(rnd() * 5), [255, 190, 60]);
  } else if (spec.kind === 'solid') {
    const x0 = 2, x1 = 13, y0 = 3, y1 = 13;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const corner = (x === x0 || x === x1) && (y === y0 || y === y1);
      if (corner && look !== 'brick') continue;
      let c = jit(base, 0.06 + variance / 600);
      if (y <= y0 + 1 || x <= x0 + 1) c = shade(c, 0.3);
      else if (y >= y1 - 1 || x >= x1 - 1) c = shade(c, -0.28);
      if (look === 'brick') {
        const row = Math.floor((y - y0) / 3);
        const off = row % 2 ? 3 : 0;
        if ((y - y0) % 3 === 2 || (x - x0 + off) % 6 === 5) c = shade(base, -0.42);
      } else if (look === 'grain') {
        if ((y + (x >> 2)) % 3 === 0) c = shade(base, -0.22);
        if (rnd() < 0.05) c = shade(base, -0.45);
      } else if (look === 'metal') {
        if ((y - y0) % 4 === 1) c = shade(base, 0.38);
        if ((x - y) % 7 === 0 && y > y0 + 2) c = shade(c, 0.15);
      } else if (look === 'steel') {
        // I-beam: bright flanges, recessed shaded web
        const flange = y <= y0 + 2 || y >= y1 - 2;
        c = shade(base, flange ? (y === y0 || y === y1 - 2 ? 0.45 : y === y1 ? -0.4 : 0.15) : (y === y0 + 3 ? -0.45 : -0.18));
        if ((x - y + 14) % 9 === 0) c = shade(c, 0.28);
      } else if (look === 'chunky') {
        if (rnd() < 0.22) c = shade(base, rnd() < 0.5 ? -0.3 : 0.25);
      } else if (look === 'glass') {
        c = shade(base, 0.12 + ((x + y) % 5 === 0 ? 0.35 : 0));
      } else if (look === 'bolted') {
        c = shade(base, y < 7 ? -0.1 : -0.3);
      }
      put(x, y, c);
    }
    if (look === 'steel') for (const bx of [4, 8, 11]) for (const by of [4, 12]) { put(bx, by, shade(base, 0.75)); put(bx, by + 1, shade(base, -0.5)); }
    if (look === 'bolted') for (const [bx, by] of [[3, 4], [12, 4], [3, 12], [12, 12]]) put(bx, by, [230, 200, 80]);
    if (look === 'bolted') for (let i = 0; i < 6; i++) { put(5 + i, 5 + i, [230, 90, 90]); put(10 - i, 5 + i, [230, 90, 90]); }
    if (look === 'glass') { put(4, 5, [255, 255, 255]); put(4, 6, [255, 255, 255]); put(5, 4, [255, 255, 255]); put(10, 11, [255, 255, 255], 0.8); put(11, 10, [255, 255, 255], 0.8); }
    if (look === 'gem') {
      cells.clear();
      const pts: Array<[number, number, number]> = [];
      for (let y = 2; y <= 14; y++) {
        const half = y <= 5 ? 3 + (y - 2) * 1.5 : Math.max(0, 7.5 - (y - 5) * 0.83);
        for (let x = 8 - Math.ceil(half); x < 8 + Math.ceil(half); x++) pts.push([x, y, half]);
      }
      for (const [x, y] of pts) {
        let c = jit(base, 0.08);
        if (y <= 5) c = shade(c, (x + y) % 3 === 0 ? 0.55 : 0.2);
        else c = shade(c, x < 8 ? 0.05 : -0.22);
        if (y === 5) c = shade(base, 0.6);
        put(x, y, c);
      }
      put(6, 3, [255, 255, 255]); put(5, 4, [255, 255, 255]);
    }
  } else if (spec.kind === 'liquid') {
    const top0 = 7;
    for (let y = top0; y <= 13; y++) for (let x = 1; x <= 14; x++) {
      const wave = Math.round(Math.sin(x * 0.9 + (key.length)) * 0.9);
      if (y < top0 + wave + 1) continue;
      const depth = (y - top0) / 7;
      let c = shade(base, 0.22 - depth * 0.5);
      if (y === top0 + wave + 1) c = shade(base, look === 'metal' ? 0.6 : 0.55);
      if (look === 'glow' && rnd() < 0.18) c = [255, 224, 90];
      if (look === 'bubbles' && rnd() < 0.1) c = shade(base, 0.7);
      if (look === 'frost' && rnd() < 0.12) c = [255, 255, 255];
      put(x, y, c);
    }
    // droplet
    target = extra;
    for (const [dx, dy] of [[0, 0], [0, 1], [-1, 2], [0, 2], [1, 2], [0, 3]]) put(8 + dx, 1 + dy, shade(base, 0.12));
    put(7, 3, shade(base, 0.7));
    put(3, 9, shade(base, 0.75)); put(4, 9, shade(base, 0.75));
    if (look === 'bubbles') { put(11, 10, shade(base, 0.8)); put(12, 11, shade(base, 0.8)); }
  } else if (spec.kind === 'gas') {
    const puffs: Array<[number, number, number]> = [[5, 9, 4], [10, 8, 4.6], [8, 5, 3.6], [8, 11, 3.2]];
    for (const [cx, cy, r] of puffs) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d <= r) {
        const light = 0.45 - d / r * 0.45 + (x < cx ? 0.12 : -0.05);
        const k = x + ',' + y;
        const prev = cells.get(k);
        if (!prev || light > 0.2) put(x, y, shade(base, light), 0.92);
      }
    }
  }
  return { cells: [...cells.values()], extra: [...extra.values()] };
}

const FLAME = (blue: boolean) => {
  const outer = blue ? '#2d7bff' : '#ff6a13';
  const mid = blue ? '#68c4ff' : '#ffb21e';
  const core = blue ? '#e8fbff' : '#fff2a6';
  return (
    <g stroke={INK} strokeWidth="2" strokeLinejoin="round">
      <path d="M24 5c2 7 11 11 11 22a11 11 0 0 1-22 0c0-5 3-8 5-11 1 3 2 4 4 4-1-5-1-10 2-15z" fill={outer} />
      <path d="M24 17c1 5 7 8 7 14a7 7 0 0 1-14 0c0-3 2-5 3-7 1 2 2 3 3 3-1-4-1-7 1-10z" fill={mid} strokeWidth="0" />
      <path d="M24 28c1 3 4 4 4 7a4 4 0 0 1-8 0c0-2 2-4 4-7z" fill={core} strokeWidth="0" />
    </g>
  );
};

export const MatterIcon: React.FC<{ id: MatId }> = ({ id }) => {
  const def = BY_ID.get(id as number)!;
  const art = useMemo(() => {
    if (MATTER[def.key].kind === 'flame') return null;
    const { cells, extra } = build(def.key, def.color, def.variance);
    const map = new Map<string, Cell>(cells.map((c) => [c.x + ',' + c.y, c]));
    return [...outline(map), ...cells, ...(extra ?? [])];
  }, [def]);
  return (
    <>
      {art ? (
        <g shapeRendering="crispEdges">
          {art.map((c, i) => (
            <rect key={i} x={c.x * P} y={c.y * P} width={P} height={P} fill={c.c} />
          ))}
        </g>
      ) : (
        FLAME(def.key === 'blue_fire')
      )}
    </>
  );
};
