import { MAT, MatId, PresetView, PresetLabel } from '../types/sandbox';

export interface PresetDefinition {
  id: string;
  name: string;
  subtitle: string;
  build: (
    w: number,
    h: number,
    setCell: (x: number, y: number, id: MatId, temp?: number, tapMat?: MatId) => void,
    spawnEntity: (kind: 'ball' | 'crate' | 'bomb' | 'walker' | 'frog' | 'firefly' | 'spider' | 'fish', x: number, y: number) => void,
    setCellData?: (x: number, y: number, value: number) => void
  ) => PresetView | void;
}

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
    id: 'calculator',
    name: 'Binary Calculator',
    subtitle: 'Working 4-bit adder built from bus gates. Flip the 8 switches (A on the left, B on the right); the 5 LEDs on the right show A + B in binary',
    build: (w, h, setCell, _spawnEntity, setCellData) => {
      // Layout is in local coordinates; (0,0) is the A-input encoder row. Everything sits at least 10 cells below the top.
      const ox = Math.max(8, ((w - 60) >> 1) + 7);
      const oy = Math.max(16, ((h - 40) >> 1) + 16);
      const put = (x: number, y: number, id: MatId) => setCell(ox + x, oy + y, id, 22);
      const bus = (x: number, y: number) => put(x, y, MAT.BUS_WIRE);
      const r = 5; // row of the XOR gates
      const STAGES = 5; // enough ripple iterations for 4-bit + 4-bit

      // --- inputs: A = bits at x -6,-4,-2,0 ; B = bits at x 6,8,10,12 (bit 0 is the leftmost encoder) ---
      const inputs: { x: number; on: boolean }[] = [
        ...[-6, -4, -2, 0].map((x, j) => ({ x, on: j === 0 || j === 2 })), // A = 5
        ...[6, 8, 10, 12].map((x, j) => ({ x, on: j === 0 || j === 1 })), // B = 3
      ];
      inputs.forEach(({ x, on }, idx) => {
        const j = idx % 4;
        put(x, 0, MAT.BUS_ENCODER);
        const swY = j % 2 === 0 ? -3 : -8; // staggered so one tap never flips two switches
        for (let y = -1; y > swY; y--) put(x, y, MAT.WIRE);
        put(x, swY, MAT.SWITCH);
        put(x, swY - 1, MAT.WIRE);
        put(x, swY - 2, MAT.BATTERY_5V);
        setCellData?.(ox + x, oy + swY, on ? 1 : 0);
      });
      for (const x of [-5, -3, -1, 7, 9, 11]) bus(x, 0);
      for (let y = 1; y <= r + 4; y++) bus(0, y); // A column (stage 0 X)
      for (let y = 1; y <= r + 3; y++) bus(6, y); // B column (stage 0 Y)

      for (let k = 0; k < STAGES; k++) {
        const xk = 8 * k;
        const yk = xk + 6;
        if (k > 0) {
          for (let y = r; y <= r + 4; y++) bus(xk, y); // X column (sum so far)
          // Y column (carry) comes up from the previous stage's carry route
          for (let y = r - 1; y <= 12 + 2 * k; y++) bus(yk, y);
        }
        // XOR gate: left = X (stub), top = Y (stub)
        bus(xk + 1, r);
        bus(xk + 2, r);
        put(xk + 3, r, MAT.GATE_XOR);
        for (let x = xk + 3; x <= xk + 5; x++) bus(x, r - 1);
        // sum out, crossing the Y column through a junction
        for (let x = xk + 3; x <= xk + 5; x++) bus(x, r + 1);
        put(yk, r + 1, MAT.JUNCTION);
        bus(xk + 7, r + 1);
        if (k === STAGES - 1) break;
        // AND gate -> carry, shifted left by one bit
        bus(xk + 1, r + 4);
        bus(xk + 2, r + 4);
        put(xk + 3, r + 4, MAT.GATE_AND);
        for (let x = xk + 3; x <= xk + 5; x++) bus(x, r + 3);
        bus(xk + 3, r + 5);
        put(xk + 3, r + 6, MAT.SHIFT_LEFT);
        const rk = 14 + 2 * k; // this stage's carry return row (staggered per stage)
        for (let y = r + 7; y <= rk; y++) {
          // the next stage's carry column crosses earlier return rows here
          if (k > 0 && y === 14 + 2 * (k - 1)) put(xk + 3, y, MAT.JUNCTION);
          else bus(xk + 3, y);
        }
        for (let x = xk + 4; x <= xk + 13; x++) {
          if (k + 1 <= STAGES - 2 && x === xk + 11) put(x, rk, MAT.JUNCTION);
          else bus(x, rk);
        }
      }

      // --- output: 5 decoders (bit 0 leftmost) each lighting an LED below it ---
      const ox0 = 8 * (STAGES - 1) + 8; // x of the sum column leaving the last XOR
      for (let y = r + 1; y <= r + 4; y++) bus(ox0, y);
      for (let x = ox0; x <= ox0 + 9; x++) {
        if ((x - ox0) % 2 === 1) {
          put(x, r + 4, MAT.BUS_DECODER);
          put(x, r + 5, MAT.LED);
        } else if (x !== ox0) bus(x, r + 4);
      }

      // --- explanation labels + live readouts, and the camera focus ---
      const labels: PresetLabel[] = [];
      const L = (x: number, y: number, text: string, size = 3, color = '#e2e8f0', bits?: PresetLabel['bits']) =>
        labels.push({ x: ox + x, y: oy + y, text, size, color, bits });
      const swCells = (xs: number[]): [number, number][] =>
        xs.map((x, j) => [ox + x, oy + (j % 2 === 0 ? -3 : -8)] as [number, number]);
      L(-4, -15.5, 'A = ', 2.2, '#7dd3fc', { cells: swCells([-6, -4, -2, 0]), kind: 'switch' });
      L(10, -15.5, 'B = ', 2.2, '#fda4af', { cells: swCells([6, 8, 10, 12]), kind: 'switch' });
      L(3, -4, '+', 3.5, '#e2e8f0');
      [-6, -4, -2, 0, 6, 8, 10, 12].forEach((x, i) => L(x, -12.5, String(1 << (i % 4)), 1.4, '#94a3b8'));
      L(32, -6, 'Tap a switch to flip it', 2, '#a3e635');
      for (let j = 0; j < 5; j++) L(ox0 + 1 + 2 * j, r + 8, String(1 << j), 1.4, '#94a3b8');
      L(ox0 + 5, r + 11.5, 'A + B = ', 2.4, '#fde68a', {
        cells: Array.from({ length: 5 }, (_, j) => [ox + ox0 + 1 + 2 * j, oy + r + 5] as [number, number]),
        kind: 'led',
      });
      return { labels, focus: { x: ox - 9, y: oy - 30, w: 70, h: 62 } };
    },
  },
  {
    id: 'reactor',
    name: 'Nuclear Reactor',
    subtitle: 'Water-cooled uranium core with a steel jacket, steam engines and a lamp. Drain the water to cause a meltdown',
    build: (w, h, setCell) => {
      const floorY = h - 10;
      const cx = Math.floor(w * 0.4);
      const x0 = cx - 25;
      const x1 = cx + 25;
      const lidY = floorY - 70;
      const waterTop = floorY - 25;

      // Ground
      for (let x = 0; x < w; x++) {
        for (let y = floorY; y < h; y++) setCell(x, y, y > h - 6 ? MAT.INDESTRUCTIBLE : MAT.STONE, 22);
      }

      // Steel pressure vessel with a lid
      for (let y = lidY; y < floorY; y++) {
        setCell(x0, y, MAT.METAL, 22);
        setCell(x1, y, MAT.METAL, 22);
      }
      for (let x = x0; x <= x1; x++) setCell(x, lidY, MAT.METAL, 22);

      // Coolant water
      for (let x = x0 + 1; x < x1; x++) {
        for (let y = waterTop; y < floorY; y++) setCell(x, y, MAT.WATER, 22);
      }

      // Fuel: 12x8 uranium core inside a 4-thick steel jacket. The jacket keeps the surrounding
      // water from smothering the reaction while still carrying heat out to the coolant.
      const coreW = 12;
      const coreH = 8;
      const jacket = 4;
      const coreX = cx - coreW / 2;
      const jacketTop = floorY - coreH - jacket;
      for (let x = coreX - jacket; x < coreX + coreW + jacket; x++) {
        for (let y = jacketTop; y < floorY; y++) setCell(x, y, MAT.METAL, 22);
      }
      for (let x = coreX; x < coreX + coreW; x++) {
        for (let y = jacketTop + jacket; y < floorY; y++) setCell(x, y, MAT.URANIUM, 22);
      }

      // Steam engines just above the water, wired out of the vessel to a lamp
      const engineY = floorY - 34;
      for (let x = x0 + 3; x < x1 - 2; x += 2) setCell(x, engineY, MAT.STEAM_ENGINE, 22);
      for (let x = x0 + 3; x <= x1 + 10; x++) setCell(x, engineY + 1, MAT.WIRE, 22);
      setCell(x1 + 11, engineY + 1, MAT.LED, 22);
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
