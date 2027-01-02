/**
 * A small sign stamped on every machine and part, so that a battery, a switch or a gate can be
 * told from its neighbours by more than its colour. Five by five, repeated every six cells.
 */
import { MAT } from '../types/sandbox';

const draw = (rows: string): number => [...rows.replace(/\|/g, '')].reduce((bits, ch, i) => (ch === '#' ? bits | (1 << i) : bits), 0);

const SIGNS: Record<number, string> = {
  [MAT.BATTERY_5V]: '.....|..#..|.###.|..#..|.....', // one cross
  [MAT.BATTERY_12V]: '.#...|###..|.#.#.|..###|...#.', // two
  [MAT.BATTERY_24V]: '#.#.#|#.#.#|#.#.#|.....|#####', // three cells
  [MAT.SWITCH]: '...#.|..#..|.#...|##.##|.....',
  [MAT.RELAY]: '#####|.#.#.|.#.#.|.#.#.|#####',
  [MAT.STEAM_ENGINE]: '#.#.#|.###.|##.##|.###.|#.#.#', // a gear
  [MAT.LASER]: '..#..|#.#.#|.###.|#.#.#|..#..',
  [MAT.TESLA_COIL]: '.###.|#...#|..#..|.###.|#####',
  [MAT.DISABLER]: '#...#|.#.#.|..#..|.#.#.|#...#',
  [MAT.SLIDING_DOOR]: '##.##|##.##|#...#|##.##|##.##',
  [MAT.REGULATOR]: '###..|#..#.|###..|#.#..|#..#.',
  [MAT.OSCILLATOR]: '.....|###..|#.#..|#.###|.....',
  [MAT.LED]: '#...#|##..#|###.#|##..#|#...#', // a diode
  [MAT.RGB_LED]: '..#..|.....|.....|.....|#...#',
  [MAT.GATE_AND]: '###..|#..#.|#...#|#..#.|###..',
  [MAT.GATE_OR]: '##...|.##..|..###|.##..|##...',
  [MAT.GATE_NOT]: '#....|##.#.|###.#|##.#.|#....',
  [MAT.GATE_XOR]: '.###.|#.#.#|#####|#.#.#|.###.',
  [MAT.BUS_ENCODER]: '#....|.#...|..###|.#...|#....',
  [MAT.BUS_DECODER]: '....#|...#.|###..|...#.|....#',
  [MAT.SHIFT_LEFT]: '..#.#|.#.#.|#.#..|.#.#.|..#.#',
  [MAT.SHIFT_RIGHT]: '#.#..|.#.#.|..#.#|.#.#.|#.#..',
  [MAT.D_LATCH]: '###..|#..#.|#..#.|#..#.|###..',
  [MAT.ADC]: '.###.|#...#|#####|#...#|#...#',
  [MAT.REPLICATOR]: '###..|#.#..|#####|..#.#|..###',
  [MAT.SAMPLE_SCANNER]: '.....|.###.|#.#.#|.###.|.....', // an eye
  [MAT.TEMP_SENSOR]: '..#..|..#..|..#..|.###.|.###.', // a thermometer
  [MAT.PUMP]: '..#..|.###.|#.#.#|..#..|..#..',
  [MAT.DRAIN]: '#.#.#|.....|#.#.#|.....|#.#.#',
  [MAT.FILTER]: '#.#.#|.#.#.|#.#.#|.#.#.|#.#.#',
  [MAT.TAP]: '.###.|..#..|#####|...##|...#.',
  [MAT.RANDOM_TAP]: '.###.|#...#|..##.|.....|..#..',
  [MAT.MIMIC]: '.....|.#.#.|.....|#...#|.###.',
  [MAT.VIRUS]: '#.#.#|.###.|##.##|.###.|#.#.#',
  [MAT.PORTAL_A]: '.###.|#...#|#.#.#|#..#.|.##..',
  [MAT.PORTAL_B]: '..##.|.#..#|#.#.#|#...#|.###.',
  [MAT.VOLCANO]: '.#.#.|..#..|.###.|.###.|#####',
};

export const GLYPH_BITS: Record<number, number> = Object.fromEntries(Object.entries(SIGNS).map(([id, rows]) => [id, draw(rows)]));

/** How much lighter or darker the sign makes a cell; `bright` is the material's own lightness. */
export function glyphShade(id: number, x: number, y: number, bright: number): number {
  const bits = GLYPH_BITS[id];
  if (bits === undefined) return 0;
  const gx = x % 6;
  const gy = y % 6;
  if (gx > 4 || gy > 4 || !(bits & (1 << (gy * 5 + gx)))) return 0;
  return bright < 0.4 ? 1.1 : -0.5;
}

/** The same signs for the shader. */
export const GLYPH_GLSL = `
float glyphOf(int id, ivec2 c, float bright) {
  int bits = 0;
  ${Object.entries(GLYPH_BITS).map(([id, bits]) => `if (id == ${id}) bits = ${bits};`).join('\n  ')}
  if (bits == 0) return 0.0;
  int gx = c.x % 6;
  int gy = c.y % 6;
  if (gx > 4 || gy > 4 || (bits & (1 << (gy * 5 + gx))) == 0) return 0.0;
  return bright < 0.4 ? 1.1 : -0.5;
}
`;
