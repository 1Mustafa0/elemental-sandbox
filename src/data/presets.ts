import { MAT, MatId, PresetView, PresetLabel } from '../types/sandbox';
import { PART, crownCells, flowerHead, plantHeight } from '../engine/plantShape';

export interface PresetDefinition {
  id: string;
  name: string;
  subtitle: string;
  /** A preset with its own map size, whatever the world-size setting says. */
  size?: { w: number; h: number };
  build: (
    w: number,
    h: number,
    setCell: (x: number, y: number, id: MatId, temp?: number, tapMat?: MatId) => void,
    spawnEntity: (kind: 'ball' | 'crate' | 'bomb' | 'walker' | 'frog' | 'firefly' | 'spider' | 'fish', x: number, y: number) => void,
    setCellData?: (x: number, y: number, value: number) => void
  ) => PresetView | void;
}

type Build = PresetDefinition['build'];

/**
 * The full village, west to east: the river with its clay bank, a meadow, ground for homes, the
 * windmill and its field, the forest, a stream with a footbridge, and a mountain with a mine in it.
 */
const wideVillage: Build = (w, h, setCell, spawnEntity, setCellData) => {
  const ground = Math.floor(h * 0.74);
  const soil = 6;
  // the town quarter between the homes and the farm: room enough that nothing is built over anything
  const east = Math.max(0, w - 420);
  const rect = (x0: number, y0: number, x1: number, y1: number, id: MatId) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x >= 0 && x < w && y >= 0 && y < h) setCell(x, y, id);
  };
  const water = (x0: number, x1: number, springs: number) => {
    rect(x0 - 1, ground, x1 + 1, ground + 5, MAT.STONE);
    rect(x0, ground, x1, ground + 4, MAT.WATER);
    // springs in the bed fill it again as water is taken
    for (let k = 0; k < springs; k++) setCellData?.(Math.floor((x0 + x1) / 2) + k * 4 - 2 * (springs - 1), ground + 5, 201);
  };
  rect(0, ground + soil, w - 1, h - 1, MAT.STONE);
  rect(0, ground, w - 1, ground + soil - 1, MAT.WET_SOIL);

  // the river
  water(5, 40, 3);

  // meadow: wild food and flowers
  for (let k = 0; k < 6; k++) rect(56 + k * 3, ground - 2 - (k % 3), 56 + k * 3, ground - 1, MAT.GRASS);
  for (const x of [58, 63, 70]) {
    const tall = plantHeight(MAT.FLOWER, x);
    const put = (cx: number, cy: number, part: number) => {
      setCell(cx, cy, MAT.FLOWER);
      setCellData?.(cx, cy, part);
    };
    for (let level = 1; level <= tall; level++) put(x, ground - level, level === tall ? PART.CENTER : PART.STEM);
    put(x + (x % 2 === 0 ? 1 : -1), ground - 2, PART.LEAF);
    for (const [dx, dy, part] of flowerHead(x)) put(x + dx, ground - tall + dy, part);
  }

  // the forest
  for (const x of [236, 251, 266, 281].map((v) => v + east)) {
    const tall = plantHeight(MAT.TREE, x);
    const put = (cx: number, cy: number, part: number) => {
      setCell(cx, cy, MAT.TREE);
      setCellData?.(cx, cy, part);
    };
    for (let y = ground - 1; y >= ground - 1 - tall; y--) {
      put(x, y, PART.STEM);
      put(x + 1, y, PART.SIDE);
    }
    for (const [cx, cy, part] of crownCells(x, ground - 1 - tall)) if (cy < ground - 1 - tall || cx < x || cx > x + 1) put(cx, cy, part);
  }

  // a stream with a footbridge over it
  water(300 + east, 316 + east, 2);
  for (let x = 299 + east; x <= 317 + east; x++) {
    setCell(x, ground, MAT.WOOD);
    setCellData?.(x, ground, PART.PLANK);
  }

  // the mountain: rock rising to a peak, with a level gallery running into it
  const roof = ground - 17;
  const mouth = 336 + east;
  const peak = 388 + east;
  for (let x = mouth - 2; x < w; x++) {
    const rise = x < peak ? 24 + ((x - mouth) * 48) / 52 : 72 - ((x - peak) * 26) / (w - peak);
    const top = ground - Math.round(rise + 3 * Math.sin(x * 0.45) + 2 * Math.sin(x * 0.17));
    rect(x, top, x, roof - 1, MAT.STONE);
  }
  rect(mouth - 8, ground, w - 1, ground + soil - 1, MAT.STONE);
  // pit props: timber that people walk past
  for (let x = mouth; x < w - 4; x += 16) {
    for (let y = roof; y < ground; y++) {
      setCell(x, y, MAT.WOOD);
      setCellData?.(x, y, PART.BEAM);
    }
  }
  const seam = (x0: number, id: MatId) => {
    rect(x0, ground - 1, x0 + 8, ground - 1, id);
    rect(x0 + 1, ground - 2, x0 + 7, ground - 2, id);
  };
  seam(342 + east, MAT.STONE);
  // the wealth of the place lies inside the rock, in veins: it has to be searched for
  const vein = (cx: number, cy: number, rx: number, ry: number, id: MatId) => {
    for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) {
      // a ragged, slanting pocket
      const sx = x + Math.round(y * 1.6);
      if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1 && (x * 7 + y * 13 + 400) % 9 !== 0) rect(cx + sx, cy + y, cx + sx, cy + y, id);
    }
  };
  // under the gallery floor, one below the other, along the line the miners will cut down
  vein(353 + east, ground + 1, 7, 2, MAT.CLAY);
  vein(367 + east, ground + 8, 8, 3, MAT.COAL);
  vein(382 + east, ground + 16, 8, 3, MAT.COPPER_ORE);
  vein(397 + east, ground + 23, 8, 3, MAT.IRON_ORE);

  for (const x of [90, 120, 150]) spawnEntity('walker', x, ground - 7);

  const sign = (x: number, text: string) => ({ x, y: ground + 12, text, size: 2.6, color: '#cbd5e1' });
  return {
    labels: [
      { x: 120, y: ground - 52, text: 'The village', size: 4, color: '#86efac' },
      sign(22, 'River'),
      sign(120, 'Homes'),
      sign(194 + east, 'Farm'),
      sign(260 + east, 'Forest'),
      sign(372 + east, 'Mine'),
    ],
    focus: { x: 0, y: ground - 46, w: 240, h: 62 },
    scene: { cave: [mouth, roof, w, ground - 1] },
    plan: { mill: { x: 176 + east, floor: ground, rows: 0 }, field: { x: 190 + east, floor: ground, wide: 22 }, road: { x0: 53, x1: mouth - 9, floor: ground }, mine: { x0: mouth, x1: w - 8, floor: ground } },
  };
};

export const PRESETS: PresetDefinition[] = [
  {
    id: 'ecosystem',
    name: 'Frog Pond & Fireflies',
    subtitle: 'Living pond with lotus flowers, algae, frogs, fish, and glowing fireflies',
    build: (w, h, setCell, spawnEntity) => {
      const groundY = Math.floor(h * 0.72);
      const pondLeft = Math.floor(w * 0.25);
      const pondRight = Math.floor(w * 0.75);
      const pondBottom = Math.floor(h * 0.88);

      spawnEntity('walker', Math.floor(w * 0.12), groundY - 8);
      spawnEntity('crate', Math.floor(w * 0.2), groundY - 8);

      // Base stone & soil terrain
      for (let x = 0; x < w; x++) {
        for (let y = groundY; y < h; y++) {
          const inPond = x > pondLeft && x < pondRight && y < pondBottom;
          if (y > h - 6) {
            setCell(x, y, MAT.INDESTRUCTIBLE);
          } else if (inPond) {
            if (y > groundY + 2) setCell(x, y, MAT.WATER, 20);
          } else {
            if (y < groundY + 8) {
              setCell(x, y, MAT.SOIL, 22);
            } else {
              setCell(x, y, MAT.STONE, 20);
            }
          }
        }
      }

      // Grass, flowers & bamboo on the banks
      for (let x = 6; x < pondLeft - 2; x += 2) {
        setCell(x, groundY - 1, MAT.GRASS, 22);
        if (x % 8 === 0) setCell(x, groundY - 2, MAT.FLOWER, 22);
      }
      for (let x = pondRight + 3; x < w - 6; x += 2) {
        setCell(x, groundY - 1, MAT.GRASS, 22);
        if (x % 10 === 0) {
          for (let by = 1; by <= 14; by++) setCell(x, groundY - by, MAT.BAMBOO, 22);
        }
      }

      // Algae & lotus & frogspawn in pond
      for (let x = pondLeft + 6; x < pondRight - 6; x += 6) {
        setCell(x, pondBottom - 3, MAT.ALGAE, 20);
        if (x % 18 === 0) {
          setCell(x, groundY + 3, MAT.LOTUS, 20);
        }
      }
      setCell(Math.floor(w * 0.42), groundY + 4, MAT.FROGSPAWN, 20);
      setCell(Math.floor(w * 0.56), groundY + 4, MAT.FROGSPAWN, 20);

      // Wooden bridge/dock & termites on far left tree
      for (let y = groundY - 18; y < groundY; y++) {
        setCell(14, y, MAT.WOOD, 22);
        setCell(15, y, MAT.WOOD, 22);
      }
      setCell(14, groundY - 19, MAT.TERMITE, 22);

      // Entities
      spawnEntity('frog', Math.floor(w * 0.3), groundY - 6);
      spawnEntity('frog', Math.floor(w * 0.7), groundY - 6);
      spawnEntity('fish', Math.floor(w * 0.45), Math.floor(h * 0.8));
      spawnEntity('fish', Math.floor(w * 0.58), Math.floor(h * 0.82));
      for (let i = 0; i < 6; i++) {
        spawnEntity('firefly', Math.floor(w * (0.2 + i * 0.12)), Math.floor(h * 0.45));
      }
    },
  },
  {
    id: 'village',
    name: 'The Village',
    subtitle: 'People who drink, cut trees, build homes, farm and sleep on their own',
    size: { w: 520, h: 160 },
    build: (w, h, setCell, spawnEntity, setCellData) => {
      const ground = Math.floor(h * 0.74);
      const soil = 6;
      // the first screenful; a wider map carries on to the right of it
      const near = Math.min(w, 240);
      const rect = (x0: number, y0: number, x1: number, y1: number, id: MatId) => {
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) setCell(x, y, id);
      };
      if (w > 340) return wideVillage(w, h, setCell, spawnEntity, setCellData);
      // one level field: stone underneath, wet soil on top so things grow
      rect(0, ground + soil, w - 1, h - 1, MAT.STONE);
      rect(0, ground, w - 1, ground + soil - 1, MAT.WET_SOIL);

      // a shallow stone-lined pool of clean water
      const poolL = 6;
      const poolR = poolL + Math.floor(near * 0.15);
      rect(poolL - 1, ground, poolR + 1, ground + 5, MAT.STONE);
      rect(poolL, ground, poolR, ground + 4, MAT.WATER);
      // a spring under the middle of the pool fills it again as water is taken
      for (let k = 0; k < 3; k++) setCellData?.(Math.floor((poolL + poolR) / 2) + k * 4 - 4, ground + 5, 201);

      // wild food
      const tuft = (x: number, tall: number) => {
        rect(x, ground - tall, x, ground - 1, MAT.GRASS);
      };
      for (let k = 0; k < 7; k++) tuft(poolR + 6 + k * 3, 2 + (k % 3));
      for (let k = 0; k < 3; k++) rect(poolR + 8 + k * 7, ground - 6, poolR + 8 + k * 7, ground - 1, MAT.FLOWER);

      // a stand of grown trees: timber that can be walked past and is planted again
      const trees: number[] = [];
      for (let k = 0; k < (w >= 200 ? 3 : 2); k++) trees.push(near - 10 - k * 15);
      for (const x of trees) {
        const tall = plantHeight(MAT.TREE, x);
        const put = (cx: number, cy: number, part: number) => {
          if (cx < 0 || cx >= w) return;
          setCell(cx, cy, MAT.TREE);
          setCellData?.(cx, cy, part);
        };
        for (let y = ground - 1; y >= ground - 1 - tall; y--) {
          put(x, y, PART.STEM);
          put(x + 1, y, PART.SIDE);
        }
        for (const [cx, cy, part] of crownCells(x, ground - 1 - tall)) if (cy < ground - 1 - tall || cx < x || cx > x + 1) put(cx, cy, part);
      }

      const people = w >= 200 ? [0.36, 0.5, 0.62] : [0.4, 0.58];
      for (const f of people) spawnEntity('walker', Math.floor(near * f), ground - 7);

      return {
        labels: [
          { x: near / 2, y: ground - 40, text: 'The village', size: 4, color: '#86efac' },
          { x: near / 2, y: ground + 12, text: 'Give them water, plants and trees, then watch', size: 2.4, color: '#a3e635' },
        ],
        focus: { x: 0, y: ground - 46, w: near, h: 62 },
      };
    },
  },
  {
    id: 'steam_tesla',
    name: 'Steam Engine & Tesla Lab',
    subtitle: 'Boil water into steam to power a Steam Engine, Neon tubes, and a Tesla Coil',
    build: (w, h, setCell) => {
      const cx = Math.floor(w * 0.35);
      const cy = Math.floor(h * 0.68);

      // Boiler chamber (brick + copper bottom)
      for (let x = cx - 18; x <= cx + 18; x++) {
        setCell(x, cy + 10, MAT.COPPER, 140);
        setCell(x, cy + 11, MAT.HEATING_WIRE, 140);
        if (Math.abs(x - cx) > 3) setCell(x, cy - 12, MAT.GLASS, 22);
      }
      for (let y = cy - 12; y <= cy + 10; y++) {
        setCell(cx - 18, y, MAT.WALL, 22);
        setCell(cx + 18, y, MAT.WALL, 22);
      }

      // Water inside boiler + battery powering heater
      for (let x = cx - 15; x <= cx + 15; x++) {
        for (let y = cy + 2; y <= cy + 9; y++) {
          setCell(x, y, MAT.WATER, 95);
        }
      }
      setCell(cx - 22, cy + 11, MAT.BATTERY_24V, 22);
      for (let x = cx - 21; x <= cx - 19; x++) {
        setCell(x, cy + 11, MAT.WIRE, 22);
      }

      // Steam Engine at chimney top
      setCell(cx, cy - 14, MAT.STEAM_ENGINE, 80);
      setCell(cx + 1, cy - 14, MAT.STEAM_ENGINE, 80);

      // Wire from Steam Engine to Tesla Coil & Neon chamber
      for (let x = cx + 2; x <= cx + 38; x++) {
        setCell(x, cy - 14, MAT.WIRE, 22);
      }
      setCell(cx + 39, cy - 14, MAT.TESLA_COIL, 22);
      setCell(cx + 39, cy - 15, MAT.TESLA_COIL, 22);

      // Neon glass bulb chamber above Tesla coil
      const nx = cx + 48;
      const ny = cy - 20;
      for (let x = nx - 8; x <= nx + 8; x++) {
        setCell(x, ny - 8, MAT.GLASS, 22);
        setCell(x, ny + 8, MAT.GLASS, 22);
      }
      for (let y = ny - 8; y <= ny + 8; y++) {
        setCell(nx - 8, y, MAT.GLASS, 22);
        setCell(nx + 8, y, MAT.GLASS, 22);
      }
      for (let x = nx - 6; x <= nx + 6; x++) {
        for (let y = ny - 6; y <= ny + 6; y++) {
          setCell(x, y, MAT.NEON, 22);
        }
      }
    },
  },
  {
    id: 'digital_bus',
    name: '8-Bit Bus & RGB Lab',
    subtitle: 'Oscillator clock, Bus Encoders, RGB LEDs, Temperature Sensor & Replicator',
    build: (w, h, setCell) => {
      const x0 = Math.floor(w * 0.2);
      const y0 = Math.floor(h * 0.42);

      // Clock + Bus Encoder -> Bus Wire -> RGB LED + Bus Decoder + E-Ink
      setCell(x0, y0, MAT.OSCILLATOR, 22);
      setCell(x0 + 1, y0, MAT.WIRE, 22);
      setCell(x0 + 2, y0, MAT.WIRE, 22);
      setCell(x0 + 3, y0, MAT.BUS_ENCODER, 22);

      // Static 5V bit on second pin for cyan/yellow cycling
      setCell(x0, y0 + 2, MAT.BATTERY_5V, 22);
      setCell(x0 + 1, y0 + 2, MAT.WIRE, 22);
      setCell(x0 + 2, y0 + 2, MAT.WIRE, 22);
      setCell(x0 + 3, y0 + 2, MAT.BUS_ENCODER, 22);

      for (let y = y0; y <= y0 + 2; y++) {
        setCell(x0 + 4, y, MAT.BUS_WIRE, 22);
      }
      for (let x = x0 + 4; x <= x0 + 36; x++) {
        setCell(x, y0 + 1, MAT.BUS_WIRE, 22);
      }

      // RGB LED bank along the bus
      for (let x = x0 + 10; x <= x0 + 14; x++) {
        setCell(x, y0, MAT.RGB_LED, 22);
      }

      // Bus Decoder -> LEDs
      setCell(x0 + 22, y0, MAT.BUS_DECODER, 22);
      setCell(x0 + 22, y0 - 1, MAT.WIRE, 22);
      setCell(x0 + 22, y0 - 2, MAT.LED, 22);

      setCell(x0 + 26, y0, MAT.BUS_DECODER, 22);
      setCell(x0 + 26, y0 - 1, MAT.WIRE, 22);
      setCell(x0 + 26, y0 - 2, MAT.LED, 22);

      // Sample Scanner + Replicator setup below
      const ry = y0 + 22;
      setCell(x0, ry, MAT.SAND, 22);
      setCell(x0 + 1, ry, MAT.SAMPLE_SCANNER, 22);
      for (let x = x0 + 2; x <= x0 + 18; x++) {
        setCell(x, ry, MAT.BUS_WIRE, 22);
      }
      setCell(x0 + 19, ry, MAT.REPLICATOR, 22);

      // Catch basin for replicated sand
      for (let x = x0 + 14; x <= x0 + 24; x++) {
        setCell(x, ry + 18, MAT.GLASS, 22);
      }
      for (let y = ry + 10; y <= ry + 18; y++) {
        setCell(x0 + 14, y, MAT.GLASS, 22);
        setCell(x0 + 24, y, MAT.GLASS, 22);
      }
    },
  },
  {
    id: 'thermite_cryo',
    name: 'Thermite, Magnesium & Cryo',
    subtitle: 'Ignite Thermite with Magnesium over Steel plates, or freeze with Liquid Nitrogen',
    build: (w, h, setCell) => {
      const cx = Math.floor(w * 0.5);
      const cy = Math.floor(h * 0.52);

      // Steel plate bridge
      for (let x = cx - 22; x <= cx + 22; x++) {
        setCell(x, cy + 4, MAT.METAL, 22);
        setCell(x, cy + 5, MAT.METAL, 22);
      }
      // Brick supports
      for (let y = cy + 6; y <= cy + 28; y++) {
        setCell(cx - 22, y, MAT.WALL, 22);
        setCell(cx + 22, y, MAT.WALL, 22);
      }
      // Aerogel chamber with liquid nitrogen below left
      for (let x = cx - 20; x <= cx - 4; x++) {
        setCell(x, cy + 28, MAT.AEROGEL, 22);
        for (let y = cy + 18; y <= cy + 27; y++) {
          setCell(x, y, MAT.LIQUID_NITROGEN, -196);
        }
      }
      // Thermite pile & magnesium fuse on top
      for (let x = cx - 8; x <= cx + 8; x++) {
        for (let y = cy - 2; y <= cy + 3; y++) {
          setCell(x, y, MAT.THERMITE, 22);
        }
      }
      for (let x = cx - 2; x <= cx + 2; x++) {
        setCell(x, cy - 3, MAT.MAGNESIUM, 22);
        setCell(x, cy - 4, MAT.MAGNESIUM, 22);
      }
      // Candle with wax & wick on right
      for (let x = cx + 32; x <= cx + 36; x++) {
        for (let y = cy + 8; y <= cy + 22; y++) {
          setCell(x, y, MAT.WAX, 22);
        }
      }
      for (let y = cy + 5; y <= cy + 16; y++) {
        setCell(cx + 34, y, MAT.WICK, 22);
      }
      setCell(cx + 34, cy + 4, MAT.FIRE, 700);
    },
  },
  {
    id: 'waterlevel',
    name: 'Water Level Meter',
    subtitle: 'Salt-water tank with a live rail on one wall and 5 probes on the other. Each LED lights when the water reaches its probe. Pour or remove water to try it',
    build: (w, h, setCell) => {
      const TW = 10; // interior width (kept narrow: current fades as it crosses the water)
      const TH = 44; // interior height
      const x0 = Math.floor(w / 2) - 14; // left wall (live rail)
      const x1 = x0 + TW + 1; // right wall
      const floorY = Math.min(h - 14, Math.floor(h * 0.5) + 28); // base of the tank
      const put = (x: number, y: number, id: MatId) => setCell(x, y, id, 22);

      // base slab and glass walls
      for (let x = x0 - 8; x <= x1 + 14; x++) {
        put(x, floorY + 1, MAT.STONE);
        put(x, floorY + 2, MAT.STONE);
      }
      for (let x = x0; x <= x1; x++) put(x, floorY, MAT.GLASS);
      for (let y = floorY - TH; y < floorY; y++) {
        put(x0, y, MAT.GLASS);
        put(x1, y, MAT.GLASS);
      }

      // power: 5V battery -> wire into the left wall, which is a full-height live rail touching the water
      put(x0 - 5, floorY - 1, MAT.BATTERY_5V);
      for (let x = x0 - 4; x <= x0; x++) put(x, floorY - 1, MAT.WIRE);
      for (let y = floorY - TH; y < floorY; y++) put(x0, y, MAT.WIRE);

      // five probes through the right wall; each runs out to its own LED
      const heights = [4, 12, 20, 28, 36];
      const labels: PresetLabel[] = [];
      heights.forEach((hh, i) => {
        const y = floorY - hh;
        for (let x = x1; x <= x1 + 4; x++) put(x, y, MAT.WIRE);
        put(x1 + 5, y, MAT.LED);
        const pct = Math.round(((i + 1) / heights.length) * 100);
        labels.push({ x: x1 + 12, y, text: `${pct}%`, size: 2.2, color: '#94a3b8' });
      });

      // starting water: surface at 14 cells (2 probes wet)
      for (let y = floorY - 14; y < floorY; y++) {
        for (let x = x0 + 1; x < x1; x++) put(x, y, MAT.SALT_WATER);
      }

      labels.push({ x: x0 + TW / 2 + 1, y: floorY - TH - 5, text: 'Water level meter', size: 3, color: '#7dd3fc' });
      labels.push({ x: x0 + TW / 2 + 1, y: floorY + 7, text: 'Pour or erase water: LEDs follow the level', size: 2, color: '#a3e635' });
      return {
        labels,
        focus: { x: x0 - 8, y: floorY - TH - 16, w: TW + 38, h: TH + 28 },
      };
    },
  },
  {
    id: 'dam',
    name: 'Smart Dam',
    subtitle: 'A reservoir fills behind a concrete dam. Gauge probes light LEDs by water level; at 80% a sensor opens the spillway drain, at lower levels it closes again',
    build: (w, h, setCell) => {
      const ox = Math.max(10, Math.floor(w / 2) - 36);
      const F = Math.min(h - 8, Math.floor(h * 0.5) + 34); // ground surface row
      const put = (x: number, y: number, id: MatId) => setCell(ox + x, F + y, id, 22);
      const labels: PresetLabel[] = [];

      // ground slab (4 thick) and the cliff that holds the reservoir on the left
      for (let x = -8; x <= 66; x++) for (let y = 0; y < 4; y++) put(x, y, MAT.STONE);
      for (let x = -8; x <= -2; x++) for (let y = -46; y < 0; y++) put(x, y, MAT.STONE);
      // soil + grass downstream of the dam
      for (let x = 37; x <= 66; x++) put(x, -1, MAT.SOIL);
      for (let x = 44; x <= 66; x++) put(x, -2, MAT.GRASS);

      // reservoir (starts at 15 cells deep) and the river feeding it
      for (let y = -15; y < 0; y++) for (let x = -1; x <= 29; x++) put(x, y, MAT.WATER);
      setCell(ox + 0, F - 38, MAT.TAP, 22, MAT.WATER);
      setCell(ox + 3, F - 38, MAT.TAP, 22, MAT.WATER);

      // dam wall: 7 thick, 34 high
      for (let x = 30; x <= 36; x++) for (let y = -34; y < 0; y++) put(x, y, MAT.CONCRETE_SOLID);

      // gauge: live pole standing in the water, powered by a battery under the ground
      put(11, 2, MAT.BATTERY_5V);
      for (let x = 12; x <= 24; x++) put(x, 2, MAT.WIRE);
      for (let y = 0; y <= 1; y++) put(24, y, MAT.WIRE);
      for (let y = -33; y < 0; y++) put(24, y, MAT.WIRE);

      // five probes (tips in the water, wires through the wall, LEDs on the downstream face)
      const levels = [6, 12, 18, 24, 30];
      levels.forEach((lv, i) => {
        const y = -lv;
        const control = lv === 24;
        const wireEnd = control ? 37 : 40;
        for (let x = 27; x <= wireEnd; x++) put(x, y, MAT.WIRE);
        if (control) {
          // inverter: gate closed (LED on) while the level is below 80%
          put(38, y, MAT.GATE_NOT);
          put(39, y, MAT.WIRE);
          put(40, y, MAT.LED);
          for (let yy = y + 1; yy <= y + 4; yy++) put(39, yy, MAT.WIRE);
          for (let x = 32; x <= 38; x++) put(x, y + 4, MAT.WIRE);
          put(31, y + 4, MAT.DISABLER); // powered = spillway shut
          put(30, y + 4, MAT.DRAIN); // spillway: removes water at the dam face
          labels.push({ x: ox + 47, y: F + y, text: 'spillway shut', size: 2.2, color: '#fda4af' });
        } else {
          put(41, y, MAT.LED);
          labels.push({ x: ox + 47, y: F + y, text: `${Math.round(((i + 1) / levels.length) * 100)}%`, size: 2.2, color: '#94a3b8' });
        }
      });

      labels.push({ x: ox + 14, y: F - 52, text: 'Smart dam', size: 3, color: '#7dd3fc' });
      labels.push({ x: ox + 28, y: F + 8, text: 'Reservoir fills; the sensor opens the spillway at 80%', size: 2, color: '#a3e635' });
      return { labels, focus: { x: ox - 10, y: F - 68, w: 86, h: 84 } };
    },
  },
  {
    id: 'reactor',
    name: 'Nuclear Power Station',
    subtitle: 'Twin water-cooled cores under a concrete dome, turbines, control room and cooling tower. Drain the water to cause a meltdown',
    build: (w, h, setCell) => {
      const floorY = h - 10;
      const big = w >= 220;
      const cx = Math.floor(w * (big ? 0.42 : 0.4));
      const half = big ? 40 : 26;
      const x0 = cx - half;
      const x1 = cx + half;
      const vesselH = Math.min(52, floorY - 40);
      const lidY = floorY - vesselH;
      const waterTop = floorY - 25;
      const labels: PresetLabel[] = [];
      const rect = (ax: number, ay: number, bx: number, by: number, id: MatId, temp = 22) => {
        for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) if (x >= 0 && x < w && y >= 0 && y < h) setCell(x, y, id, temp);
      };

      // Bedrock, stone and a concrete apron with a yellow-brick safety line
      rect(0, floorY, w - 1, h - 7, MAT.STONE);
      rect(0, h - 6, w - 1, h - 1, MAT.INDESTRUCTIBLE);
      rect(x0 - 8, floorY, x1 + 8, floorY + 1, MAT.CONCRETE_SOLID);

      // Containment dome: concrete walls and a rounded roof with a vent at the crown
      const domeR = half + 8;
      const springY = lidY + 6;
      const domeRise = Math.min(34, springY - 8);
      for (let x = cx - domeR; x <= cx + domeR; x++) {
        const t = (x - cx) / domeR;
        const top = springY - Math.round(domeRise * Math.sqrt(Math.max(0, 1 - t * t)));
        const nextT = Math.min(1, (Math.abs(x - cx) + 1) / domeR);
        const nextTop = springY - Math.round(domeRise * Math.sqrt(1 - nextT * nextT));
        if (Math.abs(x - cx) > 2) rect(x, top, x, Math.max(top + 2, nextTop + 1), MAT.CONCRETE_SOLID);
      }
      rect(cx - domeR, springY, cx - domeR + 2, floorY - 1, MAT.CONCRETE_SOLID);
      rect(cx + domeR - 2, springY, cx + domeR, floorY - 1, MAT.CONCRETE_SOLID);

      // Steel pressure vessel with a vented lid
      rect(x0, lidY, x0, floorY - 1, MAT.METAL);
      rect(x1, lidY, x1, floorY - 1, MAT.METAL);
      rect(x0, lidY, cx - 3, lidY, MAT.METAL);
      rect(cx + 3, lidY, x1, lidY, MAT.METAL);

      // Coolant
      rect(x0 + 1, waterTop, x1 - 1, floorY - 1, MAT.WATER);

      // Fuel cores: 10x7 uranium (12x8 ran away after a few minutes) inside a 4-thick steel jacket, which keeps the water from
      // smothering the reaction while still carrying heat out to it
      const coreW = 10;
      const coreH = 7;
      const jacket = 4;
      const jacketTop = floorY - coreH - jacket;
      for (const mid of big ? [cx - 21, cx + 21] : [cx]) {
        const coreX = mid - coreW / 2;
        rect(coreX - jacket, jacketTop, coreX + coreW + jacket - 1, floorY - 1, MAT.METAL);
        rect(coreX, jacketTop + jacket, coreX + coreW - 1, floorY - 1, MAT.URANIUM);
      }

      // Turbines above the water, wired out to the control room on the left
      const engineY = floorY - 34;
      for (let x = x0 + 3; x < x1 - 2; x += 2) setCell(x, engineY, MAT.STEAM_ENGINE, 22);
      const roomR = cx - domeR - 4;
      const lampX = Math.max(6, roomR - 20);
      rect(lampX, engineY + 1, x1 - 3, engineY + 1, MAT.WIRE);

      // Control room with a row of indicator lamps
      const roomTop = engineY - 8;
      if (roomR - 4 > 10) {
        const rx = Math.max(2, lampX - 3);
        rect(rx, roomTop, roomR, roomTop + 1, MAT.WALL);
        rect(rx, roomTop, rx + 1, floorY - 1, MAT.WALL);
        for (let y = engineY + 6; y < floorY; y += 1) setCell(roomR, y, MAT.WALL, 22);
        rect(rx + 3, floorY - 9, roomR - 3, floorY - 8, MAT.GLASS);
        for (let x = lampX; x <= roomR - 2; x += 3) setCell(x, engineY, MAT.LED, 22);
        labels.push({ x: (rx + roomR) / 2, y: roomTop - 4, text: 'Control room', size: 3, color: '#fde047' });
      } else {
        setCell(lampX, engineY, MAT.LED, 22);
      }

      // Cooling tower: a waisted concrete shell with steam rising from inside
      const tx = Math.min(w - 26, cx + domeR + 36);
      const towerH = Math.min(74, floorY - 24);
      if (tx - 22 > cx + domeR) {
        for (let k = 0; k < towerH; k++) {
          const y = floorY - 1 - k;
          const f = k / towerH - 0.68;
          const r = Math.round(11 + 24 * f * f);
          rect(tx - r - 1, y, tx - r, y, MAT.CONCRETE_SOLID);
          rect(tx + r, y, tx + r + 1, y, MAT.CONCRETE_SOLID);
        }
        // a shallow basin, and a vapour plume from taps high enough that it leaves the mouth
        for (let k = 0; k < 6; k++) {
          const f = k / towerH - 0.68;
          const r = Math.round(11 + 24 * f * f);
          rect(tx - r + 1, floorY - 1 - k, tx + r - 1, floorY - 1 - k, MAT.WATER);
        }
        for (const dx of [-4, 0, 4]) setCell(tx + dx, floorY - 26, MAT.TAP, 60, MAT.SMOKE);
        labels.push({ x: tx, y: floorY - towerH - 5, text: 'Cooling tower', size: 3, color: '#7dd3fc' });
      }

      labels.push({ x: cx, y: springY - domeRise - 5, text: 'Nuclear reactor', size: 4, color: '#86efac' });
      labels.push({ x: cx, y: floorY + 5, text: 'Keep the cores under water!', size: 2.4, color: '#fca5a5' });
      return { labels, focus: { x: 2, y: floorY - 100, w: w - 4, h: 112 } };
    },
  },
  {
    id: 'portal_laser',
    name: 'Portals, Lasers & Switches',
    subtitle: 'Interactive Walker toggling Switches, Laser cutting beams, and Portal A/B loop',
    build: (w, h, setCell, spawnEntity) => {
      const groundY = Math.floor(h * 0.78);
      for (let x = 8; x < w - 8; x++) {
        setCell(x, groundY, MAT.WALL, 22);
        setCell(x, groundY + 1, MAT.WALL, 22);
      }

      // Portal B high on left, Portal A on floor right
      const pxL = Math.floor(w * 0.25);
      const pxR = Math.floor(w * 0.75);
      for (let x = pxL - 4; x <= pxL + 4; x++) {
        setCell(x, Math.floor(h * 0.25), MAT.PORTAL_B, 22);
      }
      for (let x = pxR - 4; x <= pxR + 4; x++) {
        setCell(x, groundY - 1, MAT.PORTAL_A, 22);
      }

      // Sand Tap above Portal B feeding continuous loop
      setCell(pxL, Math.floor(h * 0.14), MAT.TAP, 22, MAT.SAND);
      // Conveyor belt guiding sand into Portal A
      for (let x = pxL - 5; x < pxR - 4; x++) {
        setCell(x, groundY - 1, MAT.CONVEYOR_R, 22);
      }

      // Laser + Switch + Battery + Glass shield + Sliding Door
      const lx = Math.floor(w * 0.42);
      const ly = Math.floor(h * 0.46);
      setCell(lx - 8, ly, MAT.BATTERY_12V, 22);
      setCell(lx - 7, ly, MAT.WIRE, 22);
      setCell(lx - 6, ly, MAT.SWITCH, 22);
      setCell(lx - 5, ly, MAT.WIRE, 22);
      setCell(lx - 4, ly, MAT.LASER, 22);
      // Glass lens in front of laser
      for (let y = ly - 3; y <= ly + 3; y++) {
        setCell(lx + 4, y, MAT.GLASS, 22);
      }
      // Target wood blocks
      for (let x = lx + 16; x <= lx + 20; x++) {
        for (let y = ly - 3; y <= ly + 3; y++) {
          setCell(x, y, MAT.WOOD, 22);
        }
      }

      spawnEntity('ball', pxL, Math.floor(h * 0.32));
      spawnEntity('walker', Math.floor(w * 0.36), groundY - 6);
    },
  },
];

export const FAQ_SECTIONS = [
  {
    title: 'Tips & Controls',
    items: [
      { label: 'Faster Sim', text: 'Make the world size smaller in Settings so the engine runs faster on your device.' },
      { label: 'Material Tap', text: 'Tap or click a material tile twice to convert your brush into a continuous Tap (material source).' },
      { label: 'View Mode', text: 'Cycle between Normal View, Infra-Red Thermal View, and Circuit / Bus View.' },
      { label: 'Large Toolbox', text: 'Scroll the bottom toolbox horizontally (mouse wheel or drag) to reach all 115+ materials and electronics.' },
      { label: 'Rotation & Gravity', text: 'Rotate gravity direction in Settings or tilt your device if rotation is enabled.' },
    ],
  },
  {
    title: 'Material States & Properties',
    items: [
      { label: 'States', text: 'Solid · Powder · Liquid · Gas · Wave · Entity.' },
      { label: 'Properties', text: 'Acid resistant, strong, conduct heat, conduct electricity, flammable, explosive, melt-able, freezable, plants/edible, transparent, reflective, and toxic.' },
    ],
  },
  {
    title: 'Special & Exotic Materials',
    items: [
      { label: 'Candle Wick & Wax', text: 'Candle wick draws in nearby wax or paraffin so it burns cleanly for a long time.' },
      { label: 'Magnesium & Thermite', text: 'Magnesium ribbon burns above 2000°C—hot enough to ignite Thermite, which melts through metal and brick.' },
      { label: 'Frogs & Ecosystems', text: 'Frog-spawn hatches in water into tadpoles, which eat algae to transform into frogs that lay frog-spawn.' },
      { label: 'Uranium', text: 'Generates constant heat. Keep it cooled with water or liquid nitrogen or it goes critical above 600°C!' },
      { label: 'Game of Life & Nanobots', text: 'Conway’s Game of Life spreads through empty space; Nanobots consume metals and melt at high heat.' },
    ],
  },
  {
    title: 'Analogue, Digital & 8-Bit Bus Electronics',
    items: [
      { label: 'Single-Wire Grounding', text: 'All devices share negative ground, so they only need one wire connected to a power source.' },
      { label: 'Junctions', text: 'Cross normal wires or 8-bit bus wires horizontally and vertically without shorting.' },
      { label: 'Bus En/Decoders', text: 'Chained encoders or decoders on one bus continue their bit pin count and wrap after 8 bits.' },
      { label: 'D-Latch Registers', text: 'Stores input wire/bus value when the side Clock pin is HIGH, and passes clock signals straight through.' },
      { label: 'E-Ink Display', text: 'Left and top edges are inputs. Bus 1–3 = light grey / grey / black, 4 = clear, 8 = invert. Normal wire 5V = black, 12V = clear.' },
      { label: 'Temp Sensor', text: 'Outputs -64°C to 192°C onto an 8-bit Bus; negative temperatures count down from 255.' },
    ],
  },
];
