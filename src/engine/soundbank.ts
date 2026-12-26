import { MAT } from '../types/sandbox';

/** Sound families by the physical nature of a material. */
export type BedKind = 'mercury' | 'water' | 'thick' | 'grain' | 'pebble' | 'snow' | 'fire' | 'lava' | 'gas';
export type TouchKind = BedKind | 'metal' | 'glass' | 'wood' | 'stone' | 'plant' | 'click';

const M = MAT;
const FAMILY: [TouchKind, number[]][] = [
  ['water', [M.WATER, M.SALT_WATER, M.ACID, M.LIQUID_NITROGEN, M.PETROL, M.LIQUID_GALLIUM]],
  ['mercury', [M.MERCURY]],
  ['thick', [M.OIL, M.LIQUID_WAX, M.GOO, M.FROGSPAWN, M.NANOBOTS]],
  ['grain', [M.SAND, M.SALT, M.RUST, M.SILICON, M.CONCRETE, M.SOIL, M.WET_SOIL, M.SAWDUST, M.GUNPOWDER, M.THERMITE, M.SEED]],
  ['pebble', [M.GRAVEL, M.COAL, M.URANIUM]],
  ['snow', [M.SNOW, M.ASH]],
  ['lava', [M.LAVA, M.MOLTEN_GLASS, M.MOLTEN_METAL, M.MOLTEN_COPPER, M.VOLCANO]],
  ['fire', [M.FIRE, M.BLUE_FIRE]],
  ['gas', [M.STEAM, M.SMOKE, M.NITROGEN_GAS, M.PROPANE, M.HYDROGEN, M.MERCURY_VAPOR]],
  ['metal', [M.MERCURY_SOLID, M.METAL, M.COPPER, M.PUMP, M.DRAIN, M.WIRE, M.MAGNESIUM, M.GALLIUM, M.HEATING_WIRE, M.CONVEYOR_L, M.CONVEYOR_R, M.FILTER, M.SLIDING_DOOR, M.TAP]],
  ['glass', [M.GLASS, M.DIAMOND, M.ICE, M.LCD, M.E_INK, M.NEON]],
  ['wood', [M.WOOD, M.TREE, M.BAMBOO, M.WICK, M.WAX, M.PARAFFIN, M.C4, M.FUSE]],
  ['stone', [M.WALL, M.INDESTRUCTIBLE, M.STONE, M.CLAY, M.COPPER_ORE, M.IRON_ORE, M.CONCRETE_SOLID, M.AEROGEL]],
  ['plant', [M.GRASS, M.VINE, M.FLOWER, M.MOSS, M.ALGAE, M.LOTUS, M.LILYPAD, M.LOTUS_FLOWER]],
];

const BY_ID = new Map<number, TouchKind>();
for (const [kind, ids] of FAMILY) for (const id of ids) BY_ID.set(id, kind);

export function soundFamily(id: number): TouchKind {
  return BY_ID.get(id) ?? (id >= M.JUNCTION && id <= M.TEMP_SENSOR ? 'click' : 'stone');
}

/**
 * Builds a seamless loop for one family out of many tiny events (drops, grains, bubbles),
 * which is how these sounds occur in nature. Output is normalised to a fixed loudness.
 */
export function makeBed(kind: BedKind, sr: number): Float32Array {
  const len = Math.floor(sr * 3);
  const out = new Float32Array(len);
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);

  /** Decaying sine whose pitch rises: a drop or bubble. */
  const bubble = (f: number, dur: number, amp: number, rise: number) => {
    const start = (Math.random() * len) | 0;
    const n = Math.floor(dur * sr);
    let ph = 0;
    for (let k = 0; k < n; k++) {
      const t = k / n;
      ph += (2 * Math.PI * f * (1 + rise * t)) / sr;
      const env = Math.min(1, k / (sr * 0.004)) * Math.exp(-5 * t);
      out[(start + k) % len] += Math.sin(ph) * env * amp;
    }
  };
  /** Very short filtered noise: one grain, pebble hit or crackle. */
  const grain = (dur: number, amp: number, lo: number, hi: number) => {
    const start = (Math.random() * len) | 0;
    const n = Math.max(4, Math.floor(dur * sr));
    const aHi = 1 - Math.exp((-2 * Math.PI * hi) / sr);
    const aLo = 1 - Math.exp((-2 * Math.PI * lo) / sr);
    let y1 = 0;
    let y2 = 0;
    let y3 = 0;
    for (let k = 0; k < n; k++) {
      const x = Math.random() * 2 - 1;
      y1 += aHi * (x - y1);
      y2 += aLo * (y1 - y2);
      y3 += aHi * (y1 - y2 - y3);
      out[(start + k) % len] += y3 * Math.exp((-4 * k) / n) * amp;
    }
  };
  /** Continuous low-passed noise underneath. */
  const wash = (cut: number, amp: number) => {
    const a = 1 - Math.exp((-2 * Math.PI * cut) / sr);
    let y = 0;
    let z = 0;
    const fade = Math.floor(sr * 0.05);
    for (let k = 0; k < len + fade; k++) {
      y += a * (Math.random() * 2 - 1 - y);
      z += a * (y - z);
      const w = k < fade ? k / fade : k >= len ? 1 - (k - len) / fade : 1;
      out[k % len] += z * amp * w;
    }
  };
  const many = (perSecond: number, f: () => void) => {
    for (let k = 0; k < perSecond * 3; k++) f();
  };

  if (kind === 'water') {
    // mostly soft, rounded droplets; very little noise so it does not sound gritty
    wash(450, 0.12);
    many(220, () => bubble(rnd(350, 1300), rnd(0.015, 0.05), rnd(0.02, 0.1), rnd(0.2, 0.7)));
  } else if (kind === 'mercury') {
    // heavy liquid metal: short, dull, low plops like beads knocking together, no splashing
    many(70, () => {
      bubble(rnd(130, 340), rnd(0.02, 0.05), rnd(0.15, 0.5), -0.25);
      grain(rnd(0.002, 0.005), rnd(0.03, 0.12), 300, 1400);
    });
  } else if (kind === 'thick') {
    wash(300, 0.3);
    many(40, () => bubble(rnd(130, 480), rnd(0.03, 0.09), rnd(0.08, 0.3), rnd(0.3, 0.8)));
  } else if (kind === 'grain') {
    many(1800, () => grain(rnd(0.001, 0.004), rnd(0.05, 0.3), 1500, 4500));
  } else if (kind === 'pebble') {
    many(110, () => {
      grain(rnd(0.006, 0.02), rnd(0.2, 0.9), 300, 2600);
      bubble(rnd(700, 1900), rnd(0.006, 0.014), rnd(0.02, 0.1), -0.1);
    });
  } else if (kind === 'snow') {
    many(500, () => grain(rnd(0.004, 0.014), rnd(0.04, 0.2), 250, 1100));
  } else if (kind === 'fire') {
    wash(260, 1.1);
    many(22, () => grain(rnd(0.002, 0.012), rnd(0.2, 1.0), 1200, 6000));
  } else if (kind === 'lava') {
    wash(110, 1.6);
    many(9, () => bubble(rnd(60, 180), rnd(0.08, 0.22), rnd(0.15, 0.45), rnd(0.4, 1.1)));
    many(10, () => grain(rnd(0.004, 0.02), rnd(0.05, 0.3), 700, 2500));
  } else {
    wash(3500, 0.35);
    many(60, () => grain(rnd(0.03, 0.08), rnd(0.02, 0.08), 2500, 8000));
  }

  let sum = 0;
  for (let k = 0; k < len; k++) sum += out[k] * out[k];
  const gain = 0.15 / (Math.sqrt(sum / len) || 1);
  for (let k = 0; k < len; k++) out[k] = Math.max(-1, Math.min(1, out[k] * gain));
  return out;
}

/** Struck solids: a few inharmonic partials, [frequency Hz, decay seconds, level]. */
export const STRIKE: Record<'metal' | 'glass' | 'wood' | 'stone', [number, number, number][]> = {
  metal: [[523, 0.55, 0.035], [1347, 0.38, 0.025], [2251, 0.24, 0.016], [3618, 0.14, 0.008]],
  glass: [[1865, 0.3, 0.03], [3170, 0.2, 0.018], [4730, 0.12, 0.01]],
  wood: [[190, 0.09, 0.09], [415, 0.05, 0.05], [920, 0.025, 0.02]],
  stone: [[120, 0.07, 0.09], [530, 0.03, 0.03], [1450, 0.015, 0.02]],
};
