/**
 * Surface patterns that tell one solid from another at a glance: brickwork, planks, rock,
 * concrete panels, glints on glass and ice. The same patterns are written twice, once for the
 * WebGL shader and once for the plain canvas fallback.
 */
import { MAT } from '../types/sandbox';

const hash = (x: number, y: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** How much lighter (+) or darker (-) a cell of this material is at (x, y). */
export function grain(id: number, x: number, y: number): number {
  switch (id) {
    case MAT.WALL: {
      const row = Math.floor(y / 4);
      if (y % 4 === 0 || (x + (row % 2) * 4) % 8 === 0) return 0.24;
      return (hash(Math.floor((x + (row % 2) * 4) / 8), row) - 0.5) * 0.2;
    }
    case MAT.INDESTRUCTIBLE:
      return (x + y) % 8 < 4 ? 0.14 : -0.1;
    case MAT.STONE: {
      const row = Math.floor((y + Math.floor(x / 5)) / 4);
      const k = (hash(Math.floor((x + row * 3) / 5), row) - 0.5) * 0.24;
      return hash(x, y) > 0.95 ? k - 0.16 : k;
    }
    case MAT.CONCRETE_SOLID:
      if (x % 14 === 0 || y % 9 === 0) return -0.17;
      return hash(x, y) > 0.92 ? -0.14 : 0.03;
    case MAT.WOOD: {
      if (y % 5 === 0) return -0.24;
      const board = Math.floor(y / 5);
      if ((x + Math.floor(hash(board, 3) * 17)) % 17 === 0) return -0.2;
      return Math.sin((x + hash(y, 1) * 9) * 0.55) * 0.09;
    }
    case MAT.GLASS: {
      const d = (x + y) % 16;
      return d < 2 ? 0.26 : d === 4 ? 0.16 : 0;
    }
    case MAT.ICE:
      if ((x + 2400 - y * 2) % 11 === 0) return 0.28;
      return (x * 2 + y) % 13 === 0 ? 0.2 : (x + y * 3) % 23 === 0 ? -0.1 : 0;
    case MAT.COPPER: {
      const sheen = Math.abs(((x - y + 4800) % 32) - 16);
      return (hash(Math.floor(x / 6), y) - 0.5) * 0.16 + Math.max(0, 1 - sheen / 5) * 0.18;
    }
    case MAT.C4:
      return x % 7 === 0 || y % 5 === 0 ? -0.2 : 0.03;
    default:
      return 0;
  }
}

/** The same patterns for the shader; `c` is the cell and `id` its material. */
export const GRAIN_GLSL = `
float grainOf(int id, ivec2 c) {
  float x = float(c.x);
  float y = float(c.y);
  if (id == ${MAT.WALL}) {
    int row = c.y / 4;
    int shifted = c.x + (row % 2) * 4;
    if (c.y % 4 == 0 || shifted % 8 == 0) return 0.24;
    return (hash21(vec2(float(shifted / 8), float(row))) - 0.5) * 0.2;
  }
  if (id == ${MAT.INDESTRUCTIBLE}) return (c.x + c.y) % 8 < 4 ? 0.14 : -0.1;
  if (id == ${MAT.STONE}) {
    int row = (c.y + c.x / 5) / 4;
    float k = (hash21(vec2(float((c.x + row * 3) / 5), float(row))) - 0.5) * 0.24;
    return hash21(vec2(x, y)) > 0.95 ? k - 0.16 : k;
  }
  if (id == ${MAT.CONCRETE_SOLID}) {
    if (c.x % 14 == 0 || c.y % 9 == 0) return -0.17;
    return hash21(vec2(x, y)) > 0.92 ? -0.14 : 0.03;
  }
  if (id == ${MAT.WOOD}) {
    if (c.y % 5 == 0) return -0.24;
    int board = c.y / 5;
    if ((c.x + int(hash21(vec2(float(board), 3.0)) * 17.0)) % 17 == 0) return -0.2;
    return sin((x + hash21(vec2(y, 1.0)) * 9.0) * 0.55) * 0.09;
  }
  if (id == ${MAT.GLASS}) {
    int d = (c.x + c.y) % 16;
    return d < 2 ? 0.26 : (d == 4 ? 0.16 : 0.0);
  }
  if (id == ${MAT.ICE}) {
    if ((c.x + 2400 - c.y * 2) % 11 == 0) return 0.28;
    return (c.x * 2 + c.y) % 13 == 0 ? 0.2 : ((c.x + c.y * 3) % 23 == 0 ? -0.1 : 0.0);
  }
  if (id == ${MAT.COPPER}) {
    float sheen = abs(float((c.x - c.y + 4800) % 32) - 16.0);
    return (hash21(vec2(float(c.x / 6), y)) - 0.5) * 0.16 + max(0.0, 1.0 - sheen / 5.0) * 0.18;
  }
  if (id == ${MAT.C4}) return c.x % 7 == 0 || c.y % 5 == 0 ? -0.2 : 0.03;
  return 0.0;
}
`;
