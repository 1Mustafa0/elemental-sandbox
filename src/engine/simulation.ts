import { wildlifeStep } from './wildlife';
import { drawLoose, looseStep } from './loose';
import { remarkHouses } from './humanHouse';
import type { Scene } from '../types/sandbox';
import { drawWorks } from './worksDraw';
import { drawFarm, drawWheat } from './farmDraw';
import { drawRopes } from './ropeDraw';
import { addLight, drawNight } from './nightDraw';
import { cartStep, drawMineCarts } from './mineCart';
import { drawRoad, drawLamps, drawEngine, drawTrain, drawStation, drawFeast, drawCarpentry, drawLogPile, drawDig, drawBores, drawFruit, drawOrePile, drawMine, drawGraves, drawGrove, drawVein, drawHouses, drawMill, drawHearth } from './decor';
import { Sky, WeatherMode, climate, setWeatherMode, skyAt, weatherMode } from './weather';
import { drawSky } from './weatherDraw';
import { drawCreature } from './creatureRender';
import { seasonOf } from './weather';
import { has } from './techTree';
import { drawIrrigation, irrigationStep } from './irrigation';
import { drawWaterworks, pumpStep } from './waterworks';
import { drawRescueRopes } from './ropeRescue';
import { drawBody, setAnimTime, setWardrobe } from './bodyRender';
import { darkness, resetStore, storeOf, type Store } from './humanTown';
import { HOUSE_COST } from './humanLife';
import { cloneEntity, createCrate, createHuman, impulseBody } from './bodies';
import { MATERIAL_BY_ID } from '../data/materials';
import { Entity, MAT, MatId, PresetLabel, SaveSlot, ViewMode, WorldSize } from '../types/sandbox';
import { villageSounds } from './villageAudio';
import { sandboxAudio, soundEvents } from './audio';
import { findPressureBreaks } from './gasPressure';
import { armNuke, advanceNuke, burnWreckage, raiseCloud, type NukeBlast } from './nuke';
import { BedKind, soundFamily } from './soundbank';
import { EffectsSystem } from './effects';
import { ElectronicsSolver, LaserRay, TeslaArc, LASER_DX, LASER_DY } from './electronics';
import { Grid } from './grid';
import {
  HEAT_Q_TO_C,
  MFLAG_ACID_RESISTANT,
  STATE_EMPTY,
  MAT_COLOR_B,
  MAT_COLOR_G,
  MAT_COLOR_R,
  MAT_FLAGS,
  MAT_STATE,
  MAT_VARIANCE,
  MFLAG_ELECTRONIC,
  MFLAG_WIRE_CONDUCTOR,
  STATE_GAS,
  STATE_POWDER,
  STATE_SOLID,
  STATE_LIQUID,
  celsiusToHeatQ,
  heatQToCelsius,
} from './materialsTable';
import { PART_MIN, isShapedPlant, partColor, stonePartColor } from './plantShape';
import { grain } from './materialTexture';
import { glyphShade } from './glyphs';
import { explodeGrid } from './reactions';
import { WebGL2SandboxRenderer } from './rendererWebGL2';
import { XorShift32 } from './rng';
import { StepHooks, executeSimulationTick } from './step';
import {
  CELL_FLAG_PULSE,
  CHUNK_SHIFT,
  CHUNK_SIZE,
  CHUNK_SLEEP_TICKS,
  DEFAULT_SEED,
  MAX_ENTITIES,
  THERMAL_GLOW_START_C,
  WORLD_DIMS,
} from './tuning';

export { WORLD_DIMS };
export type { LaserRay, TeslaArc };

export interface CellInspectInfo {
  x: number;
  y: number;
  matId: MatId;
  temp: number;
  volt: number;
  bus: number;
  tapMat: MatId;
  life: number;
}

export interface WorldSnapshot {
  w: number;
  h: number;
  type: Uint8Array;
  heat: Uint8Array;
  data: Uint8Array;
  /** what each cell is part of: without it a house is only loose timber */
  seed: Uint8Array;
  /** the village's memory, which undoing a stroke must not wipe */
  store: Store;
  slots: number[];
  entities: Entity[];
}

/** As many fish as one world keeps. */
const MAX_FISH = 30;

/** Air temperature right after a nuclear blast. */
const FALLOUT_AIR_C = 250;

/** Brightness offset that makes steel read as a brushed, riveted girder rather than stone. Mirrored in the WebGL shader. */
function steelShade(x: number, y: number): number {
  const row = y % 8;
  const column = x % 16;
  const n = Math.sin(Math.floor((x + y * 7) / 6) * 12.9898 + y * 78.233) * 43758.5453;
  let k = (n - Math.floor(n) - 0.5) * 0.07;
  if (row === 0) k += 0.22;
  else if (row === 1) k += 0.09;
  else if (row === 6) k -= 0.07;
  else if (row === 7) k -= 0.24;
  if (column === 0) k -= 0.18;
  else if (column === 1) k += 0.11;
  if (column === 3 || column === 13) {
    if (row === 3) k += 0.34;
    else if (row === 4) k -= 0.26;
  }
  const sheen = Math.abs(((x - y + 4800) % 48) - 24);
  return k + Math.max(0, 1 - sheen / 7) * 0.17;
}

/** Crates and baskets under the pavilion, as many as the store holds. */
function drawStore(ctx: CanvasRenderingContext2D, store: Store, sx: number, sy: number): void {
  if (store.x < 0) return;
  const piles: Array<[number, string]> = [[store.wood, '#a9713c'], [store.stone, '#9b968d'], [store.food, '#d9544d']];
  ctx.strokeStyle = '#241a2e';
  ctx.lineWidth = 1;
  piles.forEach(([n, colour], k) => {
    for (let c = 0; c < Math.min(3, Math.ceil(n / 8)); c++) {
      const x = (store.x - 2 + k * 3) * sx;
      const y = (store.floor - 2 * (c + 1)) * sy;
      ctx.fillStyle = colour;
      ctx.fillRect(x, y, 2.6 * sx, 2 * sy);
      ctx.strokeRect(x, y, 2.6 * sx, 2 * sy);
    }
  });
}

export class SandboxSimulation {
  public readonly rng: XorShift32;
  /** Separate streams so cosmetic particles and shock sampling never shift the simulation's random sequence. */
  private readonly fxRng: XorShift32;
  private readonly shockRng: XorShift32;
  public readonly grid: Grid;
  public readonly electronics: ElectronicsSolver;
  public readonly effects: EffectsSystem = new EffectsSystem();
  /** Text overlays set by presets; cleared whenever the world is cleared or resized. */
  public labels: PresetLabel[] = [];

  public entities: Entity[] = [];
  private nextEntityId = 1;

  public tickCount = 0;
  public gravityAngle = 0;
  /** Target temperature (C) applied by the Temperature Tool */
  public toolTempC = 22;
  /** Direction (0..7, clockwise from right) given to newly placed Laser Emitters */
  public laserDir = 0;
  public imgData: ImageData | null = null;
  public renderPackBuffer: Uint8Array = new Uint8Array(0);

  private readonly stepHooks: StepHooks;

  constructor(worldSize: WorldSize = 'medium', ambientTemp = 22, seed = DEFAULT_SEED) {
    this.rng = new XorShift32(seed);
    this.fxRng = new XorShift32(seed ^ 0x5f3759df);
    this.shockRng = new XorShift32(seed ^ 0x2545f491);
    this.grid = new Grid(worldSize, ambientTemp, this.rng);
    this.electronics = new ElectronicsSolver(this.grid.size);
    this.renderPackBuffer = new Uint8Array(this.grid.size * 4);

    this.stepHooks = {
      entities: this.entities,
      spawnEntity: this.spawnEntity,
      toggleSwitchAt: (cx, cy, radius) => {
        const res = this.grid.toggleSwitchAt(cx, cy, radius);
        if (res.toggled) sandboxAudio.playSwitch(res.on);
      },
      onBoom: (power) => {
        sandboxAudio.playBoom(power);
        if (power >= 0.8) this.shake = Math.max(this.shake, Math.min(1, power / 3));
      },
      onSpark: () => sandboxAudio.playSpark(),
      onNuke: (x, y) => this.detonate(x, y),
      spawnSpark: (x, y, vx, vy, life, r, g, b) =>
        this.effects.spawnSpark(x, y, vx, vy, life, r, g, b),
      spawnEmber: (x, y, vx, vy, life, r, g, b) =>
        this.effects.spawnEmber(x, y, vx, vy, life, r, g, b),
      spawnFlash: (x, y, maxR, life, r, g, b) =>
        this.effects.spawnFlash(x, y, maxR, life, r, g, b),
      spawnTracer: (x1, y1, x2, y2, life, r, g, b) =>
        this.effects.spawnTracer(x1, y1, x2, y2, life, r, g, b),
    };
  }

  public get width(): number {
    return this.grid.width;
  }

  public get height(): number {
    return this.grid.height;
  }

  public get size(): number {
    return this.grid.size;
  }

  public get type(): Uint8Array {
    return this.grid.type;
  }

  public get data(): Uint8Array {
    return this.grid.data;
  }

  public get flags(): Uint8Array {
    return this.grid.flags;
  }

  public get heat(): Uint8Array {
    return this.grid.heat;
  }

  public get ambientTemp(): number {
    return this.grid.ambientTemp;
  }

  public set ambientTemp(val: number) {
    this.restAmbient = null; // the player's own setting overrides leftover blast heat
    this.grid.setAmbientTemp(val);
  }

  public get laserRays(): LaserRay[] {
    return this.electronics.laserRays;
  }

  public get teslaArcs(): TeslaArc[] {
    return this.electronics.teslaArcs;
  }

  public getRngSeed(): number {
    return this.rng.getSeed();
  }

  public setRngSeed(seed: number): void {
    this.rng.setSeed(seed);
    this.fxRng.setSeed(seed ^ 0x5f3759df);
    this.shockRng.setSeed(seed ^ 0x2545f491);
  }

  public resize(worldSize: WorldSize): void {
    this.grid.resize(worldSize, this.rng);
    resetStore(this.grid);
    this.electronics.resize(this.grid.size);
    this.renderPackBuffer = new Uint8Array(this.grid.size * 4);
    this.imgData = null;
    this.entities.length = 0;
    this.electronics.clearOverlays();
    this.effects.clear();
    this.blasts.length = 0;
    this.labels = [];
    this.tickCount = 0;
    this.nextEntityId = 1;
  }

  public resizeDims(w: number, h: number): void {
    this.grid.resizeDims(w, h, this.rng);
    this.electronics.resize(this.grid.size);
    this.renderPackBuffer = new Uint8Array(this.grid.size * 4);
    this.imgData = null;
    this.entities.length = 0;
    this.electronics.clearOverlays();
    this.effects.clear();
    this.labels = [];
    this.tickCount = 0;
    this.nextEntityId = 1;
  }

  public clear(): void {
    this.scene = undefined;
    if (this.restAmbient !== null) this.ambientTemp = this.restAmbient;
    this.grid.clear(this.rng);
    resetStore(this.grid);
    setWeatherMode(this.grid, 'auto');
    this.grid.mayHavePortals = false;
    this.entities.length = 0;
    this.electronics.clearOverlays();
    this.effects.clear();
    this.labels = [];
    this.tickCount = 0;
    this.nextEntityId = 1;
  }

  public inBounds(x: number, y: number): boolean {
    return this.grid.inBounds(x, y);
  }

  public idx(x: number, y: number): number {
    return this.grid.idx(x, y);
  }

  public setCell = (
    x: number,
    y: number,
    id: MatId,
    customTemp?: number,
    tapSourceId?: MatId
  ): void => {
    if (id === MAT.PORTAL_A || id === MAT.PORTAL_B) {
      this.grid.mayHavePortals = true;
    }
    this.grid.setCell(x, y, id, this.rng, customTemp, tapSourceId);
  };

  public setCellData = (x: number, y: number, value: number): void => {
    if (!this.grid.inBounds(x, y)) return;
    const i = y * this.grid.width + x;
    // on a shaped cell, a part code says which piece of the plant or house this is
    if (value >= PART_MIN && isShapedPlant(this.grid.type[i])) this.grid.seed[i] = value;
    else this.grid.data[i] = value;
    this.grid.wakeCell(x, y);
  };

  public spawnEntity = (
    kind: Entity['kind'],
    x: number,
    y: number,
    vx = 0,
    vy = 0
  ): Entity | null => {
    if (!this.grid.inBounds(Math.round(x), Math.round(y))) return null;
    if (this.entities.length > MAX_ENTITIES) {
      this.entities.shift();
    }
    const radiusMap: Record<Entity['kind'], number> = {
      ball: 3.2,
      crate: 3.6,
      bomb: 3.2,
      walker: 3.5,
      frog: 2.6,
      firefly: 1.6,
      spider: 2.6,
      fish: 2.4,
      crab: 2.8,
    };
    const ent: Entity = {
      id: this.nextEntityId++,
      kind,
      x,
      y,
      vx: vx || (kind === 'firefly' || kind === 'fish' ? (this.rng.nextFloat() - 0.5) * 0.6 : 0),
      vy,
      radius: radiusMap[kind],
      angle: 0,
      timer: kind === 'bomb' ? 180 : this.rng.nextInt(100),
      dir: this.rng.chance(0.5) ? -1 : 1,
      glow: this.rng.nextFloat() * Math.PI * 2,
    };
    if (kind === 'walker') {
      ent.body = createHuman(x, y, this.gravityAngle, ent.dir);
      ent.radius = 5;
    } else if (kind === 'crate') {
      ent.body = createCrate(x, y, this.gravityAngle);
      ent.radius = 4;
    }
    if (ent.body && (vx || vy)) impulseBody(ent.body, vx, vy);
    this.entities.push(ent);
    return ent;
  };

  /** Draw order of the pump pipe being painted (flow runs from the first cell drawn to the last). */
  private pumpOrder = 0;
  private lastSowing = { x: 0, y: 0, tick: -1000 };

  public paintBrush(
    cx: number,
    cy: number,
    radius: number,
    toolId: MatId,
    isTapMode: boolean
  ): void {
    // land shaped by hand: villagers there level it and tunnel into it themselves
    storeOf(this.grid).drawn = true;
    const w = this.grid.width;
    if (toolId === MAT.TOOL_ERASER) {
      const r2 = radius * radius;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy <= r2) {
            this.grid.eraseCell(cx + dx, cy + dy);
          }
        }
      }
      const killR = Math.max(4, radius + 1.5);
      const killR2 = killR * killR;
      for (let k = this.entities.length - 1; k >= 0; k--) {
        const e = this.entities[k];
        const ex = e.x - cx;
        const ey = e.y - cy;
        if (ex * ex + ey * ey <= killR2) {
          this.entities.splice(k, 1);
        }
      }
      return;
    }

    if (toolId === MAT.TOOL_TEMP) {
      const q = celsiusToHeatQ(this.toolTempC);
      const r2 = Math.max(2, radius * radius);
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > r2) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (!this.grid.inBounds(nx, ny)) continue;
          const i = ny * w + nx;
          if (this.grid.type[i] === MAT.EMPTY) continue;
          this.grid.heat[i] = q;
          this.grid.wakeCell(nx, ny);
          this.grid.wakeThermalCell(nx, ny);
        }
      }
      return;
    }

    if (toolId === MAT.TOOL_CHARGE) {
      const r2 = Math.max(4, radius * radius);
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy <= r2) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (!this.grid.inBounds(nx, ny)) continue;
            const i = ny * w + nx;
            const id = this.grid.type[i];
            if ((MAT_FLAGS[id] & MFLAG_WIRE_CONDUCTOR) !== 0) {
              this.grid.setVolt(i, 12);
              this.grid.flags[i] |= CELL_FLAG_PULSE;
              this.grid.wakeCell(nx, ny);
            }
            if (id === MAT.NEON || id === MAT.NITROGEN_GAS) {
              this.grid.setVolt(i, 18);
              this.grid.wakeCell(nx, ny);
            }
            if (id === MAT.C4 || id === MAT.GUNPOWDER) {
              this.grid.heat[i] = celsiusToHeatQ(450);
              this.grid.wakeCell(nx, ny);
            }
          }
        }
      }
      return;
    }

    if (toolId === MAT.LIGHTNING) {
      this.spawnBoltVisual(cx, cy);
      this.electronics.spawnLightningBolt(this.grid, this.rng, cx, cy, 55, 24, this.stepHooks);
      return;
    }

    if (toolId >= MAT.ENT_BALL && toolId <= MAT.ENT_CRAB) {
      if (isTapMode && (toolId === MAT.ENT_FROG || toolId === MAT.ENT_FIREFLY)) {
        this.setCell(cx, cy, MAT.TAP, this.ambientTemp, toolId);
        return;
      }
      const kindMap: Record<number, Entity['kind']> = {
        [MAT.ENT_BALL]: 'ball',
        [MAT.ENT_CRATE]: 'crate',
        [MAT.ENT_BOMB]: 'bomb',
        [MAT.ENT_WALKER]: 'walker',
        [MAT.ENT_FROG]: 'frog',
        [MAT.ENT_FIREFLY]: 'firefly',
        [MAT.ENT_SPIDER]: 'spider',
        [MAT.ENT_FISH]: 'fish',
        [MAT.ENT_CRAB]: 'crab',
      };
      const kind = kindMap[toolId];
      if (kind) {
        this.spawnEntity(kind, cx, cy);
      }
      return;
    }

    const r2 = radius * radius;
    // Plant tiles drop seeds of that species instead of finished plants
    const SPECIES: Record<number, number> = {
      [MAT.GRASS]: 1,
      [MAT.FLOWER]: 2,
      [MAT.BAMBOO]: 3,
      [MAT.TREE]: 6,
      [MAT.WHEAT]: 7,
      [MAT.VINE]: 4,
      [MAT.MOSS]: 5,
    };
    if (toolId === MAT.PUMP) this.pumpOrder = (this.pumpOrder + 1) & 255;
    const seedSpecies = SPECIES[toolId] ?? 0;
    const placeSeed = seedSpecies !== 0;
    // Sowing drops a small handful, not a brushful: one touch is a few plants
    if ((placeSeed || toolId === MAT.SEED) && !isTapMode) {
      this.sow(cx, cy, radius, seedSpecies);
      return;
    }
    const st = placeSeed ? STATE_POWDER : MAT_STATE[toolId];
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy <= r2) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!this.grid.inBounds(nx, ny)) continue;
          const existing = this.grid.type[ny * w + nx];
          if (existing === MAT.INDESTRUCTIBLE && toolId !== MAT.INDESTRUCTIBLE) continue;

          if (isTapMode) {
            this.setCell(nx, ny, MAT.TAP, this.ambientTemp, placeSeed ? MAT.SEED : toolId);
          } else {
            if (radius > 2 && (st === STATE_POWDER || st === STATE_GAS) && this.rng.chance(0.3)) {
              continue;
            }
            // Big liquid brushes pour in a loose stream instead of stamping a solid disc
            if (radius > 3 && st === STATE_LIQUID && this.rng.chance(0.35)) {
              continue;
            }
            // Flames, liquids, powders and gases never delete what is already there.
            // A flame heats (and so ignites or melts) the material it touches instead.
            if (existing !== MAT.EMPTY && existing !== toolId && st !== STATE_SOLID) {
              const exState = MAT_STATE[existing];
              if (exState !== STATE_GAS) {
                if (toolId === MAT.FIRE || toolId === MAT.BLUE_FIRE) {
                  const ei = ny * w + nx;
                  const flameQ = celsiusToHeatQ(toolId === MAT.FIRE ? 720 : 1500);
                  if (this.grid.heat[ei] < flameQ) this.grid.heat[ei] = flameQ;
                  this.grid.wakeCell(nx, ny);
                }
                continue;
              }
            }
            this.setCell(nx, ny, toolId);
            if (toolId === MAT.PUMP) this.grid.data[ny * w + nx] = this.pumpOrder;
            if (toolId === MAT.LASER) this.grid.data[ny * w + nx] = this.laserDir & 7;
          }
        }
      }
    }
  }

  private sow(cx: number, cy: number, radius: number, species: number): void {
    const last = this.lastSowing;
    // holding still or jittering does not keep adding; a drag sows as it travels
    const since = this.tickCount - last.tick;
    const near = Math.hypot(cx - last.x, cy - last.y) < radius + 3;
    if (near && since >= 0 && since < 30) return;
    this.lastSowing = { x: cx, y: cy, tick: this.tickCount };

    let left = Math.max(1, Math.round(radius / 2));
    for (let attempt = 0; attempt < 24 && left > 0; attempt++) {
      const dx = this.rng.nextInt(radius * 2 + 1) - radius;
      const dy = this.rng.nextInt(radius * 2 + 1) - radius;
      const x = cx + dx;
      const y = cy + dy;
      if (dx * dx + dy * dy > radius * radius || !this.grid.inBounds(x, y)) continue;
      const i = y * this.grid.width + x;
      if (MAT_STATE[this.grid.type[i]] !== STATE_EMPTY && MAT_STATE[this.grid.type[i]] !== STATE_GAS) continue;
      this.setCell(x, y, MAT.SEED);
      this.grid.data[i] = species;
      left--;
    }
  }

  /** Rotate Laser Emitters near a tap by 45 degrees clockwise. Returns true if one was found. */
  public rotateLaserAt(cx: number, cy: number, radius = 2): boolean {
    const w = this.grid.width;
    let hit = false;
    let nextDir = 0;
    for (let dy = -radius; dy <= radius && !hit; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!this.grid.inBounds(nx, ny)) continue;
        if (this.grid.type[ny * w + nx] === MAT.LASER) {
          nextDir = (this.grid.data[ny * w + nx] + 1) & 7;
          hit = true;
          break;
        }
      }
    }
    if (!hit) return false;
    // Rotate every laser touching the tapped one together so a block of emitters stays aligned
    for (let dy = -radius - 2; dy <= radius + 2; dy++) {
      for (let dx = -radius - 2; dx <= radius + 2; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!this.grid.inBounds(nx, ny)) continue;
        if (this.grid.type[ny * w + nx] === MAT.LASER) this.grid.data[ny * w + nx] = nextDir;
      }
    }
    sandboxAudio.playSwitch(true);
    return true;
  }

  public toggleSwitchAt(cx: number, cy: number, radius = 3): boolean {
    if (this.rotateLaserAt(cx, cy, 1)) return true;
    const res = this.grid.toggleSwitchAt(cx, cy, radius);
    if (res.toggled) {
      sandboxAudio.playSwitch(res.on);
    }
    return res.toggled;
  }

  public inspectCell(x: number, y: number): CellInspectInfo | null {
    if (!this.grid.inBounds(x, y)) return null;
    const i = this.grid.idx(x, y);
    return {
      x,
      y,
      matId: this.grid.type[i],
      temp: heatQToCelsius(this.grid.heat[i]),
      volt: this.grid.getVolt(i),
      bus: this.grid.getBus(i),
      tapMat: this.grid.getTapMat(i),
      life: this.grid.data[i],
    };
  }

  public explode(cx: number, cy: number, radius: number, heat: number, leaveFire = true): void {
    explodeGrid(this.grid, this.rng, cx, cy, radius, heat, leaveFire, this.stepHooks);
  }

  public step(): void {
    this.tickCount++;
    executeSimulationTick(
      this.grid,
      this.rng,
      this.electronics,
      this.tickCount,
      this.gravityAngle,
      this.stepHooks
    );
    this.effects.step(this.fxRng);
    if (this.tickCount % 10 === 0) irrigationStep(this.grid, this.tickCount, this.sky() === 'rain');
    this.grid.creatures = this.entities;
    wildlifeStep(this.grid, this.entities, this.tickCount);
    if (this.tickCount % 10 === 0) looseStep(this.grid, this.tickCount, darkness(this.tickCount) > 0.4);
    if (this.tickCount % 10 === 0) pumpStep(this.grid, this.entities, this.tickCount);
    if (this.blasts.length) this.stepBlasts();
    // the air cools by about a degree a second
    if (this.restAmbient !== null && this.tickCount % 60 === 0) {
      const next = Math.max(this.restAmbient, this.grid.ambientTemp - 1);
      this.grid.setAmbientTemp(next);
      if (next === this.restAmbient) this.restAmbient = null;
    }
    if ((this.tickCount & 1) === 0) this.ambientEffects();
    if ((this.tickCount & 3) === 0) this.thermalShock();
    if (this.tickCount % 12 === 0) this.gasPressure();
    if (this.grid.hasSolute && (this.tickCount & 1) === 0) this.diffuseSolute();
  }

  /** Dissolved acid keeps spreading through still water until the solution is even. */
  private diffuseSolute(): void {
    const g = this.grid;
    const w = g.width;
    const h = g.height;
    let found = false;
    for (let i = 0; i < w * h; i++) {
      const a = g.data[i];
      if (a === 0 || (g.type[i] !== MAT.WATER && g.type[i] !== MAT.SALT_WATER)) continue;
      found = true;
      if (a >= 2 && this.corrodeWithSolution(i, a)) continue;
      const x = (i % w) + this.shockRng.nextInt(11) - 5;
      const y = ((i / w) | 0) + this.shockRng.nextInt(11) - 5;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const k = y * w + x;
      if (g.type[k] !== MAT.WATER && g.type[k] !== MAT.SALT_WATER) continue;
      const sum = a + g.data[k];
      const half = (sum + (this.shockRng.chance(0.5) ? 1 : 0)) >> 1;
      g.data[i] = half;
      g.data[k] = sum - half;
      g.renderRowBandDirty[((i / w) | 0) >> CHUNK_SHIFT] = 1;
      g.renderRowBandDirty[y >> CHUNK_SHIFT] = 1;
    }
    g.hasSolute = found;
  }

  /** Dilute acid still eats what acid eats, only slower the weaker it is, and it gets used up. */
  private corrodeWithSolution(i: number, strength: number): boolean {
    // gentle when weak, close to the pure acid's bite when the solution is strong
    if (!this.shockRng.chance(strength * 0.0001 + strength * strength * 0.000002)) return false;
    const g = this.grid;
    const w = g.width;
    const d = this.shockRng.nextInt(4);
    const x = (i % w) + (d === 0 ? -1 : d === 1 ? 1 : 0);
    const y = ((i / w) | 0) + (d === 2 ? -1 : d === 3 ? 1 : 0);
    if (!g.inBounds(x, y)) return false;
    const t = g.type[y * w + x];
    const s = MAT_STATE[t];
    if (t === MAT.EMPTY || s === STATE_LIQUID || s === STATE_GAS) return false;
    if (t === MAT.INDESTRUCTIBLE || (MAT_FLAGS[t] & MFLAG_ACID_RESISTANT) !== 0) return false;
    g.eraseCell(x, y);
    g.wakeCell(x, y);
    g.data[i] = Math.max(0, strength - 15);
    // a fizz of bubbles where it bites
    this.effects.spawnEmber(x + 0.5, y + 0.5, (Math.random() - 0.5) * 0.1, -0.2, 18, 0.7, 1.0, 0.7);
    return true;
  }

  private blasts: NukeBlast[] = [];
  /** Air temperature to drift back to while the world is still hot from a nuclear blast. */
  private restAmbient: number | null = null;

  private detonate(x: number, y: number): boolean {
    // uranium caught inside a blast that is already running is part of that blast
    if (this.blasts.some((b) => Math.hypot(x - b.x, y - b.y) <= b.radius)) return true;
    const blast = armNuke(this.grid, x, y);
    if (!blast) return false;
    this.blasts.push(blast);
    this.restAmbient ??= this.grid.ambientTemp;
    this.grid.setAmbientTemp(FALLOUT_AIR_C);
    sandboxAudio.playNuke();
    this.shake = 1;
    const r = Math.min(110, blast.radius);
    this.effects.spawnFlash(x, y, r * 3, 40, 1.0, 0.97, 0.85);
    this.effects.spawnFlash(x, y, r * 1.6, 70, 1.0, 0.6, 0.2);
    for (let k = 0; k < 90; k++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.5 + Math.random() * 4.5;
      this.effects.spawnSpark(x, y, Math.cos(ang) * spd, Math.sin(ang) * spd - 1, 30 + ((Math.random() * 40) | 0), 1.0, 0.75, 0.3);
    }
    return true;
  }

  private stepBlasts(): void {
    for (let k = this.blasts.length - 1; k >= 0; k--) {
      const b = this.blasts[k];
      if (b.front >= b.radius) {
        this.shake = Math.max(this.shake, (b.burn / 420) * 0.35);
        if (!burnWreckage(this.grid, this.shockRng, b)) this.blasts.splice(k, 1);
        continue;
      }
      const running = advanceNuke(this.grid, this.shockRng, b);
      this.shake = 1;
      for (let e = this.entities.length - 1; e >= 0; e--) {
        const ent = this.entities[e];
        if (Math.hypot(ent.x - b.x, ent.y - b.y) <= b.front) this.entities.splice(e, 1);
      }
      if (!running) {
        raiseCloud(this.grid, this.shockRng, b);
        sandboxAudio.playNuke();
      }
    }
  }

  private tapCharge = new Map<number, number>();

  /** The blast of escaping gas: throws the nearest gas out through a fresh hole. */
  private ventGas(hx: number, hy: number): void {
    const g = this.grid;
    const w = g.width;
    const at = (x: number, y: number) => (g.inBounds(x, y) ? g.type[y * w + x] : -1);
    const isGas = (id: number) => id >= 0 && MAT_STATE[id] === STATE_GAS;
    // the inside is the side that holds gas; the jet points away from it
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!isGas(at(hx - dx, hy - dy))) continue;
      let thrown = 0;
      for (let depth = 1; depth <= 8 && thrown < 24; depth++) {
        for (let side = -depth; side <= depth && thrown < 24; side++) {
          const sx = hx - dx * depth + dy * side;
          const sy = hy - dy * depth + dx * side;
          if (!isGas(at(sx, sy))) continue;
          const reach = 3 + this.shockRng.nextInt(12);
          const spread = this.shockRng.nextInt(reach) - (reach >> 1);
          const tx = hx + dx * reach + dy * spread;
          const ty = hy + dy * reach + dx * spread;
          if (at(tx, ty) !== MAT.EMPTY) continue;
          g.swapCellsXY(sx, sy, sy * w + sx, tx, ty, ty * w + tx);
          g.wakeCell(tx, ty);
          thrown++;
        }
      }
      for (let k = 0; k < 8; k++) {
        const v = 0.8 + Math.random() * 1.6;
        const j = (Math.random() - 0.5) * 0.9;
        this.effects.spawnSpark(hx + 0.5, hy + 0.5, dx * v + dy * j, dy * v + dx * j, 16, 0.75, 0.82, 0.92);
      }
      return;
    }
  }
  /** Too much (or too hot) gas in a sealed space bursts its weakest wall. */
  private gasPressure(): void {
    const g = this.grid;
    const w = g.width;
    const broken = findPressureBreaks(g, this.tapCharge);
    if (!broken.length) return;
    let glass = false;
    for (const i of broken) {
      const x = i % w;
      const y = (i / w) | 0;
      if (g.type[i] === MAT.GLASS || g.type[i] === MAT.ICE) glass = true;
      this.setCell(x, y, MAT.EMPTY);
      this.ventGas(x, y);
      for (let k = 0; k < 3; k++) {
        this.effects.spawnSpark(x + 0.5, y + 0.5, (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.6, 14, 0.85, 0.85, 0.9);
      }
    }
    if (glass) sandboxAudio.playGlassBreak(((broken[0] % w) / w) * 2 - 1);
    else sandboxAudio.playBoom(0.5);
    this.shake = Math.max(this.shake, 0.2);
  }

  private lastBoltTick = -99;

  /**
   * Fish breed: two grown ones close together in open water now and then leave a fry, which grows
   * up in half a minute. Crowded water, or a world already full of them, has no more.
   */
  private breedFish(): void {
    const g = this.grid;
    const wet = (x: number, y: number) => g.inBounds(x, y) && g.type[y * g.width + x] === MAT.WATER;
    const fish = this.entities.filter((e) => e.kind === 'fish' && wet(Math.round(e.x), Math.round(e.y)));
    for (const f of fish) if (f.radius < 2.4) f.radius = Math.min(2.4, f.radius + 0.035);
    let count = this.entities.filter((e) => e.kind === 'fish').length;
    for (const f of fish) {
      if (count >= MAX_FISH) return;
      if (f.radius < 2.4) continue;
      const near = fish.filter((o) => o !== f && Math.hypot(o.x - f.x, o.y - f.y) < 16);
      if (!near.some((o) => o.radius >= 2.4) || near.length > 6 || !this.rng.chance(0.02)) continue;
      // room to swim: most of the water round about has to be open
      let water = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -4; dx <= 4; dx++) if (wet(Math.round(f.x) + dx, Math.round(f.y) + dy)) water++;
      if (water < 20) continue;
      this.spawnEntity('fish', f.x, f.y);
      this.entities[this.entities.length - 1].radius = 1.1;
      count++;
    }
  }

  /**
   * Visible lightning strike: a forked, jagged bolt from the top of the sky down to the strike point,
   * drawn as fading tracers (blue glow + white core) plus a flash, sparks, shake and thunder.
   * Purely cosmetic (Math.random); the physical bolt is still spawned by the electronics solver.
   */
  private spawnBoltVisual(cx: number, cy: number): void {
    if (this.tickCount - this.lastBoltTick < 8) return; // hold-to-draw: one strike at a time
    this.lastBoltTick = this.tickCount;
    const fx = this.effects;
    const sx = cx + (Math.random() - 0.5) * Math.min(40, this.grid.width * 0.15);
    const sy = Math.max(0, cy - Math.max(60, this.grid.height * 0.7));
    // midpoint displacement from sky to strike point
    let pts: number[][] = [[sx, sy], [cx, cy]];
    let disp = Math.hypot(cx - sx, cy - sy) * 0.22;
    for (let level = 0; level < 5; level++) {
      const next: number[][] = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const mx = (a[0] + b[0]) / 2 + (Math.random() - 0.5) * 2 * disp;
        const my = (a[1] + b[1]) / 2 + (Math.random() - 0.5) * disp * 0.4;
        next.push(a, [mx, my]);
      }
      next.push(pts[pts.length - 1]);
      pts = next;
      disp *= 0.55;
    }
    const draw = (p: number[][], life: number, glowW: number, coreW: number) => {
      for (let i = 0; i < p.length - 1; i++) {
        fx.spawnTracer(p[i][0], p[i][1], p[i + 1][0], p[i + 1][1], life + 10, 0.16, 0.1, 0.34, glowW * 2.6);
        fx.spawnTracer(p[i][0], p[i][1], p[i + 1][0], p[i + 1][1], life + 6, 0.35, 0.65, 1.0, glowW);
        fx.spawnTracer(p[i][0], p[i][1], p[i + 1][0], p[i + 1][1], life, 0.95, 0.98, 1.0, coreW);
      }
    };
    draw(pts, 18, 3.2, 1.0);
    // forks
    const forks = 2 + ((Math.random() * 3) | 0);
    for (let f = 0; f < forks; f++) {
      const start = pts[4 + ((Math.random() * (pts.length - 8)) | 0)];
      const dir = Math.random() < 0.5 ? -1 : 1;
      const branch: number[][] = [[start[0], start[1]]];
      let bx = start[0], by = start[1];
      const n = 6 + ((Math.random() * 6) | 0);
      for (let k = 0; k < n; k++) {
        bx += dir * (1 + Math.random() * 3.5);
        by += 1.5 + Math.random() * 3.5;
        if (by >= cy) break;
        branch.push([bx, by]);
      }
      draw(branch, 13, 1.8, 0.6);
      // and a twig off the branch
      const from = branch[branch.length >> 1];
      let tx = from[0];
      let ty = from[1];
      const twig: number[][] = [[tx, ty]];
      for (let k = 0; k < 4; k++) {
        tx -= dir * (0.5 + Math.random() * 2.5);
        ty += 1 + Math.random() * 2.5;
        if (ty >= cy) break;
        twig.push([tx, ty]);
      }
      draw(twig, 9, 0.9, 0.35);
    }
    fx.spawnFlash(cx, cy, 20, 12, 0.6, 0.8, 1.0);
    fx.spawnFlash(sx, sy, 34, 14, 0.45, 0.4, 0.85); // the cloud it leaps from
    fx.spawnFlash(cx, cy, 7, 8, 1.0, 1.0, 1.0); // white heat where it lands
    for (let k = 0; k < 14; k++) {
      const a = Math.random() * Math.PI;
      const s = 0.8 + Math.random() * 2;
      fx.spawnSpark(cx, cy, Math.cos(a) * s * (Math.random() < 0.5 ? -1 : 1), -Math.sin(a) * s, 10 + Math.random() * 12, 0.75, 0.9, 1.0);
    }
    this.shake = Math.max(this.shake, 0.22);
    sandboxAudio.playThunder();
  }

  /** Screen-shake strength 0..1, set by explosions and decayed by the UI each frame. */
  public shake = 0;

  /**
   * Cosmetic ambience: samples random cells and spawns particles / sounds for what they are doing
   * (smoke over flames, sparks off molten material, bubbles in boiling liquid).
   * Uses Math.random so the deterministic simulation RNG is never touched.
   */
  /** Sudden temperature differences crack glass (into shards) and hot stone (into gravel). */
  private thermalShock(): void {
    const g = this.grid;
    const w = g.width;
    const h = g.height;
    const samples = Math.max(60, (w * h) >> 4);
    for (let n = 0; n < samples; n++) {
      const x = this.shockRng.nextInt(w);
      const y = this.shockRng.nextInt(h);
      const i = y * w + x;
      if (g.type[i] === MAT.STONE) {
        // Hot rock quenched by something cold splits into gravel
        const ts = HEAT_Q_TO_C[g.heat[i]];
        if (ts < 300) continue;
        const nbs = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
        const quenched = nbs.some((k) => {
          if (k < 0) return false;
          const t = g.type[k];
          const wet = t === MAT.WATER || t === MAT.SALT_WATER || t === MAT.ICE || t === MAT.SNOW || t === MAT.LIQUID_NITROGEN;
          return wet && ts - HEAT_Q_TO_C[g.heat[k]] >= 200;
        });
        if (quenched && this.shockRng.chance(0.7)) {
          this.setCell(x, y, MAT.GRAVEL, ts);
          sandboxAudio.playMaterial(MAT.STONE);
          this.effects.spawnSpark(x + 0.5, y + 0.5, (Math.random() - 0.5) * 0.8, -0.5, 14, 0.8, 0.78, 0.72);
        }
        continue;
      }
      if (g.type[i] !== MAT.GLASS) continue;
      const tg = HEAT_Q_TO_C[g.heat[i]];
      let worst = 0;
      if (x > 0) worst = Math.max(worst, Math.abs(tg - HEAT_Q_TO_C[g.heat[i - 1]]) * (g.type[i - 1] === 0 ? 0 : 1));
      if (x < w - 1) worst = Math.max(worst, Math.abs(tg - HEAT_Q_TO_C[g.heat[i + 1]]) * (g.type[i + 1] === 0 ? 0 : 1));
      if (y > 0) worst = Math.max(worst, Math.abs(tg - HEAT_Q_TO_C[g.heat[i - w]]) * (g.type[i - w] === 0 ? 0 : 1));
      if (y < h - 1) worst = Math.max(worst, Math.abs(tg - HEAT_Q_TO_C[g.heat[i + w]]) * (g.type[i + w] === 0 ? 0 : 1));
      if (worst >= 150 && this.shockRng.chance(0.05)) {
        this.setCell(x, y, MAT.SAND, tg);
        sandboxAudio.playGlassBreak((x / w) * 2 - 1);
        this.effects.spawnSpark(x + 0.5, y + 0.5, (Math.random() - 0.5) * 0.8, -0.4, 12, 0.8, 0.9, 1.0);
      }
    }
  }

  private litLamps = 0;
  private flowAmount: Partial<Record<BedKind, number>> = {};
  private flowPan: Partial<Record<BedKind, number>> = {};
  /** Sounds of moving water, falling powder, molten pools and active machines. */
  private flowSounds(): void {
    const g = this.grid;
    const w = g.width;
    const h = g.height;
    const cells: Partial<Record<BedKind, number>> = {};
    const xs: Partial<Record<BedKind, number>> = {};
    for (let n = 0; n < 700; n++) {
      const x = (Math.random() * w) | 0;
      const y = (Math.random() * (h - 1)) | 0;
      const i = y * w + x;
      const t = g.type[i];
      if (t === 0) continue;
      const kind = soundFamily(t);
      // molten rock and fire sound even at rest; liquids and powders only while moving
      if (kind !== 'lava' && kind !== 'fire') {
        if (kind !== 'mercury' && kind !== 'water' && kind !== 'thick' && kind !== 'grain' && kind !== 'pebble' && kind !== 'snow' && kind !== 'gas') continue;
        if (kind === 'gas' ? HEAT_Q_TO_C[g.heat[i]] < 60 : g.type[i + w] !== 0) continue;
      }
      cells[kind] = (cells[kind] ?? 0) + 1;
      xs[kind] = (xs[kind] ?? 0) + x;
    }
    // estimate the real number of cells from the sample, smooth it, and let loudness grow
    // with the square root of the amount, like many small sources together
    const scale = (w * (h - 1)) / 700;
    const FULL: Record<BedKind, number> = { mercury: 350, water: 500, thick: 500, grain: 500, pebble: 350, snow: 500, fire: 700, lava: 900, gas: 900 };
    for (const kind of Object.keys(FULL) as BedKind[]) {
      const count = cells[kind] ?? 0;
      const amount = (this.flowAmount[kind] ?? 0) + (count * scale - (this.flowAmount[kind] ?? 0)) * 0.35;
      this.flowAmount[kind] = amount;
      if (count > 0) this.flowPan[kind] = ((xs[kind] ?? 0) / count / w) * 2 - 1;
      sandboxAudio.setLayer(kind, amount < 3 ? 0 : Math.min(1, Math.sqrt(amount / FULL[kind])), this.flowPan[kind] ?? 0);
    }

    if (soundEvents.pump > 0) sandboxAudio.playPump();
    if (soundEvents.laser > 0) sandboxAudio.playLaser();
    if (soundEvents.tesla > 0) sandboxAudio.playTesla();
    if (soundEvents.door > 0) sandboxAudio.playDoor();
    soundEvents.pump = soundEvents.laser = soundEvents.tesla = soundEvents.door = 0;

    // click when more lamps are lit than a moment ago
    let lit = 0;
    for (let k = 0; k < g.slotCount; k++) {
      if (g.type[g.slotCellIdx[k]] === MAT.LED && g.slotVolt[k] >= 3) lit++;
    }
    if (lit > this.litLamps) sandboxAudio.playTap(1250, 0.03, 0.03);
    this.litLamps = lit;
  }

  private ambientEffects(): void {
    const g = this.grid;
    const w = g.width;
    const h = g.height;
    const fx = this.effects;
    const samples = 220;
    let fire = 0;
    let bubbles = 0;
    let hiss = 0;
    for (let n = 0; n < samples; n++) {
      const x = (Math.random() * w) | 0;
      const y = (Math.random() * h) | 0;
      const i = y * w + x;
      const t = g.type[i];
      if (t === 0) continue;
      const above = y > 0 ? g.type[i - w] : 1;
      if (t === MAT.FIRE || t === MAT.BLUE_FIRE) {
        fire++;
        if (above === 0 && Math.random() < 0.5) {
          // grey smoke puff drifting up
          fx.spawnEmber(x + 0.5, y - 1, (Math.random() - 0.5) * 0.12, -0.12 - Math.random() * 0.1, 40 + Math.random() * 30, 0.2, 0.2, 0.22);
        }
        if (Math.random() < 0.2) {
          const blue = t === MAT.BLUE_FIRE;
          fx.spawnEmber(x + 0.5, y, (Math.random() - 0.5) * 0.3, -0.2, 28, blue ? 0.3 : 1.0, blue ? 0.6 : 0.5, blue ? 1.0 : 0.12);
        }
      } else if (t === MAT.LAVA || t === MAT.MOLTEN_GLASS || t === MAT.MOLTEN_METAL || t === MAT.MOLTEN_COPPER) {
        if (above === 0 && Math.random() < 0.35) {
          const a = Math.random() * Math.PI;
          fx.spawnSpark(x + 0.5, y, Math.cos(a) * 0.6, -Math.sin(a) * 1.1, 16 + Math.random() * 10, 1.0, 0.62, 0.2);
        }
        if (Math.random() < 0.08) fire++;
        // molten material touching water: hiss and steam sparkle
        if (y + 1 < h && (g.type[i + w] === MAT.WATER || g.type[i + w] === MAT.SALT_WATER)) {
          hiss++;
          fx.spawnEmber(x + 0.5, y - 1, (Math.random() - 0.5) * 0.2, -0.25, 34, 0.75, 0.8, 0.85);
        }
      } else if (t === MAT.WATER || t === MAT.SALT_WATER || t === MAT.ACID) {
        if (HEAT_Q_TO_C[g.heat[i]] >= 85 && Math.random() < 0.5) {
          bubbles++;
          // bubble rises through the liquid; a pale pop at the surface
          fx.spawnEmber(x + 0.5, y, (Math.random() - 0.5) * 0.1, -0.2, 14 + Math.random() * 10, 0.7, 0.9, 1.0);
        }
      }
    }
    if (bubbles > 0 && Math.random() < Math.min(0.8, bubbles * 0.25)) sandboxAudio.playBubble();
    if (hiss > 0 && Math.random() < 0.15) sandboxAudio.playHiss();
    this.flowSounds();
    villageSounds(g, this.entities);
    if (storeOf(this.grid).carts?.length) cartStep(this.grid, storeOf(this.grid));
    if (this.tickCount % 60 === 0) this.breedFish();
  }

  /**
   * Packs dirty 32-row chunk bands into persistent RGBA8 renderPackBuffer with zero allocations
   * and uploads contiguous dirty spans via gl.texSubImage2D. Returns number of uploaded rows.
   */
  public syncWebGLGrid(
    renderer: { uploadCellRows(packedCells: Uint8Array, startY: number, rowCount: number): void },
    forceFull = false
  ): number {
    const w = this.grid.width;
    const h = this.grid.height;
    const neededLen = w * h * 4;
    if (this.renderPackBuffer.length !== neededLen) {
      this.renderPackBuffer = new Uint8Array(neededLen);
      forceFull = true;
    }

    const buf = this.renderPackBuffer;
    const typeArr = this.grid.type;
    const dataArr = this.grid.data;
    const heatArr = this.grid.heat;
    const cellToSlot = this.grid.cellToSlot;
    const slotVolt = this.grid.slotVolt;
    const slotBus = this.grid.slotBus;
    const hasSlots = this.grid.slotCount > 0;

    const chunksX = this.grid.chunksX;
    const chunksY = this.grid.chunksY;
    const rowDirty = this.grid.renderRowBandDirty;
    const chunkIdle = this.grid.chunkIdleTicks;
    const chunkTherm = this.grid.chunkThermalActive;

    let uploadedRows = 0;
    let spanStartY = -1;

    for (let cy = 0; cy < chunksY; cy++) {
      let bandDirty = forceFull || rowDirty[cy] !== 0;
      if (!bandDirty) {
        const chunkRow = cy * chunksX;
        for (let cx = 0; cx < chunksX; cx++) {
          const cIdx = chunkRow + cx;
          if (chunkIdle[cIdx] < CHUNK_SLEEP_TICKS || chunkTherm[cIdx] !== 0) {
            bandDirty = true;
            break;
          }
        }
      }

      const y0 = cy << CHUNK_SHIFT;
      const y1 = Math.min(h, y0 + CHUNK_SIZE);

      if (bandDirty) {
        rowDirty[cy] = 0;
        for (let y = y0; y < y1; y++) {
          const row = y * w;
          for (let x = 0; x < w; x++) {
            const i = row + x;
            const p = i << 2;
            buf[p] = typeArr[i];
            buf[p + 1] = dataArr[i];
            buf[p + 2] = heatArr[i];
            if (isShapedPlant(typeArr[i])) {
              // plants carry their part (leaf, petal...) where circuits carry voltage
              buf[p + 3] = this.grid.seed[i] >= PART_MIN ? this.grid.seed[i] : 0;
            } else if (hasSlots) {
              const s = cellToSlot[i];
              if (s !== -1) {
                const vq = Math.min(31, Math.max(0, Math.round(slotVolt[s] * 2)));
                buf[p + 3] = (slotBus[s] & 7) | (vq << 3);
              } else {
                buf[p + 3] = 0;
              }
            } else {
              buf[p + 3] = 0;
            }
          }
        }
        if (spanStartY === -1) spanStartY = y0;
        uploadedRows += y1 - y0;
      } else if (spanStartY !== -1) {
        renderer.uploadCellRows(buf, spanStartY, y0 - spanStartY);
        spanStartY = -1;
      }
    }

    if (spanStartY !== -1) {
      renderer.uploadCellRows(buf, spanStartY, h - spanStartY);
    }

    return uploadedRows;
  }

  public getActiveChunkCount(): number {
    return this.grid.getActiveChunkCount();
  }

  public getTotalChunkCount(): number {
    return this.grid.numChunks;
  }

  public hashState(): number {
    return this.grid.hashState(this.entities, this.rng.getSeed());
  }

  public renderToContext(ctx: CanvasRenderingContext2D, viewMode: ViewMode): void {
    const w = this.grid.width;
    const h = this.grid.height;
    if (!this.imgData || this.imgData.width !== w || this.imgData.height !== h) {
      this.imgData = ctx.createImageData(w, h);
    }

    const data = this.imgData.data;
    const tTick = this.tickCount;
    const typeArr = this.grid.type;
    const heatArr = this.grid.heat;
    const dataArr = this.grid.data;
    const seedArr = this.grid.seed;

    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        const p = i << 2;
        const id = typeArr[i];

        if (viewMode === 'infrared') {
          let t = heatQToCelsius(heatArr[i]) * 2;
          let count = 2;
          if (x > 0) {
            t += heatQToCelsius(heatArr[i - 1]);
            count++;
          }
          if (x < w - 1) {
            t += heatQToCelsius(heatArr[i + 1]);
            count++;
          }
          if (y > 0) {
            t += heatQToCelsius(heatArr[i - w]);
            count++;
          }
          if (y < h - 1) {
            t += heatQToCelsius(heatArr[i + w]);
            count++;
          }
          const avgT = t / count;

          let r = 18;
          let g = 4;
          let b = 10;

          if (avgT < -10) {
            const c = Math.min(1, (-avgT - 10) / 180);
            r = 8;
            g = Math.round(24 + c * 110);
            b = Math.round(70 + c * 185);
          } else if (avgT < 40) {
            const c = Math.max(0, (avgT - 10) / 30);
            r = Math.round(22 + c * 65);
            g = 4;
            b = 10;
          } else if (avgT < 250) {
            const c = (avgT - 40) / 210;
            r = Math.round(87 + c * 168);
            g = Math.round(6 + c * 32);
            b = 4;
          } else if (avgT < 850) {
            const c = (avgT - 250) / 600;
            r = 255;
            g = Math.round(38 + c * 155);
            b = Math.round(c * 12);
          } else {
            const c = Math.min(1, (avgT - 850) / 900);
            r = 255;
            g = Math.round(193 + c * 60);
            b = Math.round(12 + c * 175);
          }

          if (id !== MAT.EMPTY) {
            r = Math.max(0, r - 22);
            g = Math.max(0, g - 16);
          }

          data[p] = r;
          data[p + 1] = g;
          data[p + 2] = b;
          data[p + 3] = 255;
          continue;
        }

        if (id === MAT.EMPTY) {
          const vy = (y / h - 0.5) * 2;
          const vx = (x / w - 0.5) * 2;
          const dist = Math.min(1, Math.sqrt(vx * vx + vy * vy) * 0.72);
          if (viewMode === 'circuit') {
            data[p] = Math.round(24 - dist * 8);
            data[p + 1] = Math.round(22 - dist * 7);
            data[p + 2] = Math.round(52 - dist * 16);
          } else {
            data[p] = Math.round(56 - dist * 16);
            data[p + 1] = Math.round(48 - dist * 14);
            data[p + 2] = Math.round(108 - dist * 24);
          }
          data[p + 3] = 255;
          continue;
        }

        let r = MAT_COLOR_R[id];
        let g = MAT_COLOR_G[id];
        let b = MAT_COLOR_B[id];
        const vSeed = (seedArr[i] % 31) - 15;
        const varAmt = MAT_VARIANCE[id];

        if (seedArr[i] >= PART_MIN && isShapedPlant(id)) [r, g, b] = id === MAT.STONE ? stonePartColor(seedArr[i], x, y) : partColor(id, seedArr[i]) ?? [r, g, b];

        if (id === MAT.METAL) {
          const k = 1 + steelShade(x, y);
          r = Math.min(255, r * k);
          g = Math.min(255, g * k);
          b = Math.min(255, b * k);
        } else if (varAmt > 0) {
          const delta = Math.round((vSeed / 15) * varAmt);
          r = Math.max(0, Math.min(255, r + delta));
          g = Math.max(0, Math.min(255, g + delta));
          b = Math.max(0, Math.min(255, b + delta));
        }
        const pattern = (seedArr[i] < PART_MIN ? grain(id, x, y) : 0) || glyphShade(id, x, y, (r * 0.3 + g * 0.6 + b * 0.1) / 255);
        if (pattern) {
          r = Math.max(0, Math.min(255, r * (1 + pattern)));
          g = Math.max(0, Math.min(255, g * (1 + pattern)));
          b = Math.max(0, Math.min(255, b * (1 + pattern)));
        }

        const cellVolt = this.grid.getVolt(i);
        const cellBus = this.grid.getBus(i);

        if (id === MAT.FIRE) {
          const flick = Math.sin(tTick * 0.4 + i) * 25;
          r = 255;
          g = Math.max(60, Math.min(240, 145 + flick));
          b = Math.max(10, Math.min(90, 28 + flick * 0.5));
        } else if (id === MAT.BLUE_FIRE) {
          const flick = Math.sin(tTick * 0.5 + i) * 25;
          r = Math.max(40, 85 + flick);
          g = Math.min(255, 190 + flick);
          b = 255;
        } else if (id === MAT.NEON && cellVolt > 1) {
          r = 255;
          g = 72;
          b = 138;
        } else if (id === MAT.NITROGEN_GAS && cellVolt > 1) {
          r = 188;
          g = 112;
          b = 255;
        } else if (id === MAT.LED) {
          if (cellVolt >= 3) {
            r = 255;
            g = 72;
            b = 64;
          } else {
            r = 108;
            g = 38;
            b = 44;
          }
        } else if (id === MAT.LCD) {
          if (cellVolt >= 3) {
            r = 16;
            g = 18;
            b = 24;
          } else {
            r = 178;
            g = 202;
            b = 220;
          }
        } else if (id === MAT.RGB_LED) {
          const c = cellBus & 7;
          if (c === 0) {
            r = 56;
            g = 58;
            b = 72;
          } else {
            r = c & 1 ? 255 : 28;
            g = c & 2 ? 255 : 28;
            b = c & 4 ? 255 : 28;
          }
        } else if (id === MAT.E_INK) {
          const shade = dataArr[i];
          if (shade === 0) {
            r = 242;
            g = 240;
            b = 232;
          } else if (shade === 1) {
            r = 178;
            g = 176;
            b = 170;
          } else if (shade === 2) {
            r = 98;
            g = 98;
            b = 96;
          } else {
            r = 24;
            g = 24;
            b = 28;
          }
        } else if (id === MAT.SWITCH) {
          if (dataArr[i] > 0) {
            r = 74;
            g = 222;
            b = 128;
          } else {
            r = 132;
            g = 140;
            b = 158;
          }
        } else if (id === MAT.SLIDING_DOOR) {
          if (dataArr[i] === 1) {
            r = 54;
            g = 62;
            b = 88;
          }
        } else if (id === MAT.WIRE || id === MAT.HEATING_WIRE) {
          if (cellVolt >= 1) {
            const boost = Math.min(1, cellVolt / 12);
            r = Math.round(r + (255 - r) * boost);
            g = Math.round(g + (218 - g) * boost);
            b = Math.round(b + (88 - b) * boost);
          }
          const tc = heatQToCelsius(heatArr[i]);
          if (id === MAT.HEATING_WIRE && tc > 120) {
            r = 255;
            g = Math.min(200, Math.round(60 + tc * 0.1));
            b = 30;
          }
        } else if (id === MAT.BUS_WIRE) {
          if (cellBus > 0) {
            r = 124;
            g = 224;
            b = 255;
          }
        } else if (id === MAT.PORTAL_A || id === MAT.PORTAL_B) {
          const pulse = Math.sin(tTick * 0.25 + x + y) * 28;
          r = Math.max(0, Math.min(255, r + pulse));
          g = Math.max(0, Math.min(255, g + pulse));
        }

        if (id !== MAT.FIRE && id !== MAT.BLUE_FIRE) {
          const tc = HEAT_Q_TO_C[heatArr[i]];
          if (tc >= THERMAL_GLOW_START_C) {
            const t = Math.min(1, (tc - THERMAL_GLOW_START_C) / 1400);
            let gr: number;
            let gg: number;
            let gb: number;
            if (t < 0.35) {
              const u = t / 0.35;
              gr = 180 + 75 * u;
              gg = 18 + 90 * u;
              gb = 8 + 14 * u;
            } else if (t < 0.75) {
              const u = (t - 0.35) / 0.4;
              gr = 255;
              gg = 108 + 115 * u;
              gb = 22 + 80 * u;
            } else {
              const u = (t - 0.75) / 0.25;
              gr = 255;
              gg = 223 + 32 * u;
              gb = 102 + 138 * u;
            }
            const mix = Math.min(0.92, 0.28 + t * 0.64);
            r = Math.round(r + (gr - r) * mix);
            g = Math.round(g + (gg - g) * mix);
            b = Math.round(b + (gb - b) * mix);
          }
        }

        if (viewMode === 'circuit' && (MAT_FLAGS[id] & MFLAG_ELECTRONIC) === 0) {
          r = (r * 0.28) | 0;
          g = (g * 0.28) | 0;
          b = (b * 0.34) | 0;
        }

        data[p] = r;
        data[p + 1] = g;
        data[p + 2] = b;
        data[p + 3] = 255;
      }
    }

    ctx.putImageData(this.imgData, 0, 0);
  }

  public renderOverlays(ctx: CanvasRenderingContext2D, scaleX: number, scaleY: number): void {
    // Direction markers on every Laser Emitter so its aim is visible even when idle
    {
      const g = this.grid;
      const w = g.width;
      let drawn = 0;
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.fillStyle = '#ff385c';
      ctx.lineWidth = Math.max(1, scaleX * 0.35);
      ctx.lineCap = 'round';
      for (let s = 0; s < g.slotCount && drawn < 400; s++) {
        const ci = g.slotCellIdx[s];
        if (g.type[ci] !== MAT.LASER) continue;
        drawn++;
        const d = g.data[ci] & 7;
        const cx = ((ci % w) + 0.5) * scaleX;
        const cy = (Math.floor(ci / w) + 0.5) * scaleY;
        const ex = cx + LASER_DX[d] * 0.9 * scaleX;
        const ey = cy + LASER_DY[d] * 0.9 * scaleY;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ex, ey, Math.max(1.2, scaleX * 0.3), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    const rays = this.electronics.laserRays;
    if (rays.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#ff385c';
      ctx.lineWidth = Math.max(1.5, scaleY * 0.75);
      ctx.shadowColor = '#ff385c';
      ctx.shadowBlur = 8;
      for (let i = 0; i < rays.length; i++) {
        const ray = rays[i];
        ctx.beginPath();
        ctx.moveTo(ray.x1 * scaleX, ray.y1 * scaleY);
        ctx.lineTo(ray.x2 * scaleX, ray.y2 * scaleY);
        ctx.stroke();
      }
      ctx.restore();
    }

    const arcs = this.electronics.teslaArcs;
    if (arcs.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#d4f1ff';
      ctx.lineWidth = Math.max(1.5, scaleX * 0.65);
      ctx.shadowColor = '#70c4ff';
      ctx.shadowBlur = 10;
      for (let i = 0; i < arcs.length; i++) {
        const arc = arcs[i];
        ctx.beginPath();
        for (let k = 0; k < arc.pts.length; k++) {
          const [px, py] = arc.pts[k];
          if (k === 0) ctx.moveTo(px * scaleX, py * scaleY);
          else ctx.lineTo(px * scaleX, py * scaleY);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    this.renderEntities(ctx, scaleX, scaleY);
  }

  /** What is falling from the sky at this moment. */
  public sky(): Sky {
    return skyAt(weatherMode(this.grid), this.tickCount, this.entities.some((e) => e.body?.kind === 'human' && e.body.alive));
  }

  public scene?: Scene;

  public get weather(): WeatherMode {
    return weatherMode(this.grid);
  }

  public set weather(mode: WeatherMode) {
    setWeatherMode(this.grid, mode, this.tickCount);
  }

  public renderEntities(ctx: CanvasRenderingContext2D, scaleX: number, scaleY: number): void {
    // a village has its nights
    const people = this.entities.some((e) => e.body?.kind === 'human' && e.body.alive);
    const dark = people ? darkness(this.tickCount) : 0;
    setAnimTime(this.tickCount);
    setWardrobe({ winter: seasonOf(this.tickCount) === 'Winter', rain: this.sky() === 'rain', woven: people && has(storeOf(this.grid), 'weaving') });
    // trimmings go on first, so that night falls over them too
    if (people) {
      if (this.entities.some((e) => e.body)) drawFruit(ctx, this.grid, scaleX, scaleY);
      drawStation(ctx, this.grid, storeOf(this.grid), this.tickCount, scaleX, scaleY);
      drawWorks(ctx, this.grid, storeOf(this.grid), this.tickCount, scaleX, scaleY);
      drawHouses(ctx, this.grid, this.entities, this.tickCount, scaleX, scaleY);
      drawVein(ctx, this.grid, storeOf(this.grid), scaleX, scaleY);
      drawGrove(ctx, storeOf(this.grid), scaleX, scaleY);
      drawGraves(ctx, this.grid, storeOf(this.grid), scaleX, scaleY);
      drawMine(ctx, this.grid, storeOf(this.grid), this.tickCount, scaleX, scaleY);
      drawDig(ctx, this.grid, this.tickCount, scaleX, scaleY);
      drawBores(ctx, this.grid, storeOf(this.grid), this.tickCount, scaleX, scaleY);
      drawMineCarts(ctx, this.grid, storeOf(this.grid), scaleX, scaleY);
      drawOrePile(ctx, this.grid, storeOf(this.grid), scaleX, scaleY);
      drawLogPile(ctx, this.grid, storeOf(this.grid), scaleX, scaleY);
      drawRoad(ctx, this.grid, storeOf(this.grid), this.tickCount, scaleX, scaleY);
      drawLamps(ctx, this.grid, storeOf(this.grid), scaleX, scaleY);
      drawEngine(ctx, this.grid, storeOf(this.grid), this.tickCount, scaleX, scaleY);
      drawTrain(ctx, this.grid, storeOf(this.grid), this.tickCount, scaleX, scaleY);
      drawCarpentry(ctx, this.grid, this.entities, this.tickCount, scaleX, scaleY);
      drawIrrigation(ctx, this.grid, storeOf(this.grid), this.tickCount, scaleX, scaleY);
      drawLoose(ctx, this.grid, storeOf(this.grid), this.entities, dark > 0.4, scaleX, scaleY);
      drawWaterworks(ctx, this.grid, storeOf(this.grid), this.entities, this.tickCount, scaleX, scaleY);
      drawFarm(ctx, this.grid, storeOf(this.grid), this.tickCount, scaleX, scaleY);
      drawMill(ctx, this.grid, storeOf(this.grid), this.tickCount, scaleX, scaleY);
      drawHearth(ctx, storeOf(this.grid), this.tickCount, scaleX, scaleY);
    }
    drawWheat(ctx, this.grid, this.tickCount, scaleX, scaleY);
    drawRopes(ctx, this.grid, this.entities, this.tickCount, scaleX, scaleY);
    drawSky(ctx, this.grid, climate(this.grid, this.tickCount, people), this.tickCount, scaleX, scaleY);
    if (people) {
      drawFeast(ctx, storeOf(this.grid), this.tickCount, scaleX, scaleY);
      drawStore(ctx, storeOf(this.grid), scaleX, scaleY);
    }
    if (dark > 0.4) {
      // lamps behind the windows of finished houses
      ctx.fillStyle = 'rgba(255,205,100,0.75)';
      for (const e of this.entities) {
        const b = e.body;
        if (!b?.alive || b.size !== undefined || b.home === undefined || b.homeY === undefined || (b.built ?? 0) < HOUSE_COST) continue;
        ctx.fillRect((b.home + 10) * scaleX, (b.homeY - 9) * scaleY, 4 * scaleX, 4 * scaleY);
        ctx.fillStyle = '#6b4a2e';
        ctx.fillRect((b.home + 11.85) * scaleX, (b.homeY - 9) * scaleY, 0.3 * scaleX, 4 * scaleY);
        ctx.fillRect((b.home + 10) * scaleX, (b.homeY - 7.15) * scaleY, 4 * scaleX, 0.3 * scaleY);
        ctx.fillStyle = 'rgba(255,205,100,0.75)';
        addLight(b.home + 12, b.homeY - 7, 12, 0.14);
      }
    }
    drawRescueRopes(ctx, this.entities, scaleX, scaleY);
    for (let i = 0; i < this.entities.length; i++) {
      const ent = this.entities[i];
      if (ent.body) {
        drawBody(ctx, ent, scaleX, scaleY);
        continue;
      }
      const ex = ent.x * scaleX;
      const ey = ent.y * scaleY;
      const er = ent.radius * Math.min(scaleX, scaleY);

      ctx.save();
      ctx.translate(ex, ey);

      if (drawCreature(ctx, ent, er)) {
        ctx.restore();
        continue;
      }

      if (ent.kind === 'ball') {
        ctx.rotate(ent.angle);
        ctx.fillStyle = '#f25757';
        ctx.strokeStyle = '#1f1b38';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, er, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.arc(-er * 0.3, -er * 0.3, er * 0.25, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'crate') {
        ctx.rotate(ent.angle * 0.3);
        ctx.fillStyle = '#c48748';
        ctx.strokeStyle = '#3c2410';
        ctx.lineWidth = 1.5;
        ctx.fillRect(-er, -er, er * 2, er * 2);
        ctx.strokeRect(-er, -er, er * 2, er * 2);
        ctx.beginPath();
        ctx.moveTo(-er, -er);
        ctx.lineTo(er, er);
        ctx.stroke();
      } else if (ent.kind === 'bomb') {
        ctx.fillStyle = '#2d3342';
        ctx.strokeStyle = '#11141c';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, er, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        const sparkOn = ((ent.timer >> 3) & 1) === 0;
        ctx.fillStyle = sparkOn ? '#ffba26' : '#ff4d2e';
        ctx.beginPath();
        ctx.arc(er * 0.65, -er * 0.75, er * 0.35, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'walker') {
        ctx.fillStyle = '#5ac8fa';
        ctx.strokeStyle = '#18243a';
        ctx.lineWidth = 1.4;
        ctx.fillRect(-er * 0.6, -er * 0.2, er * 1.2, er * 1.1);
        ctx.strokeRect(-er * 0.6, -er * 0.2, er * 1.2, er * 1.1);
        ctx.fillStyle = '#ffd9b3';
        ctx.beginPath();
        ctx.arc(0, -er * 0.65, er * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#18243a';
        ctx.fillRect(ent.dir > 0 ? er * 0.12 : -er * 0.32, -er * 0.75, er * 0.2, er * 0.2);
      } else if (ent.kind === 'frog') {
        ctx.fillStyle = '#4cd94c';
        ctx.strokeStyle = '#194a19';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, er * 1.1, er * 0.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-er * 0.4, -er * 0.55, er * 0.3, 0, Math.PI * 2);
        ctx.arc(er * 0.4, -er * 0.55, er * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.arc(-er * 0.4, -er * 0.55, er * 0.12, 0, Math.PI * 2);
        ctx.arc(er * 0.4, -er * 0.55, er * 0.12, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'firefly') {
        const pulse = (Math.sin(ent.glow) + 1) * 0.5;
        ctx.fillStyle = `rgba(252, 245, 95, ${0.35 + pulse * 0.65})`;
        ctx.shadowColor = '#fcf55f';
        ctx.shadowBlur = 8 + pulse * 10;
        ctx.beginPath();
        ctx.arc(0, 0, er * (0.9 + pulse * 0.4), 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'spider') {
        ctx.strokeStyle = '#151824';
        ctx.fillStyle = '#2d3247';
        ctx.lineWidth = 1.2;
        for (let l = -1; l <= 1; l += 2) {
          for (let a = -1; a <= 1; a++) {
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(l * er * 1.35, a * er * 0.65);
            ctx.stroke();
          }
        }
        ctx.beginPath();
        ctx.arc(0, 0, er * 0.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (ent.kind === 'fish') {
        ctx.scale(ent.dir, 1);
        ctx.fillStyle = '#ff9242';
        ctx.strokeStyle = '#5c2608';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(0, 0, er * 1.15, er * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-er * 1.0, 0);
        ctx.lineTo(-er * 1.7, -er * 0.55);
        ctx.lineTo(-er * 1.7, er * 0.55);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (ent.kind === 'crab') {
        ctx.fillStyle = '#ff7b1c';
        ctx.strokeStyle = '#181a24';
        ctx.lineWidth = 1.2;
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(s * er * 0.5, 0);
          ctx.lineTo(s * er * 1.2, er * 0.45);
          ctx.moveTo(s * er * 0.4, -er * 0.2);
          ctx.lineTo(s * er * 1.0, -er * 0.9);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(s * er * 1.0, -er * 0.95, er * 0.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.ellipse(0, 0, er * 0.85, er * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();
    }
    drawNight(ctx, this.grid, this.tickCount, dark, scaleX, scaleY);
  }

  /** Fast in-memory copy of the world, used by Undo */
  public captureSnapshot(): WorldSnapshot {
    const g = this.grid;
    const slots: number[] = [];
    for (let s = 0; s < g.slotCount; s++) {
      slots.push(g.slotCellIdx[s], g.slotBus[s], g.slotTapMat[s], g.slotLatch[s]);
    }
    return {
      w: g.width,
      h: g.height,
      type: g.type.slice(),
      heat: g.heat.slice(),
      data: g.data.slice(),
      seed: g.seed.slice(),
      store: structuredClone(storeOf(g)),
      slots,
      entities: this.entities.map(cloneEntity),
    };
  }

  public restoreSnapshot(sn: WorldSnapshot): boolean {
    const g = this.grid;
    if (sn.w !== g.width || sn.h !== g.height) return false;
    const mode = this.weather;
    const scene = this.scene;
    this.clear();
    this.weather = mode; // undo takes back strokes, not the sky
    this.scene = scene;
    g.type.set(sn.type);
    g.heat.set(sn.heat);
    g.data.set(sn.data);
    g.seed.set(sn.seed);
    Object.assign(storeOf(g), structuredClone(sn.store));
    for (let i = 0; i < sn.type.length; i++) {
      const id = sn.type[i];
      if (id === MAT.PORTAL_A || id === MAT.PORTAL_B) {
        g.mayHavePortals = true;
        break;
      }
    }
    for (let k = 0; k < sn.slots.length; k += 4) {
      const s = g.ensureSparseSlot(sn.slots[k]);
      g.slotBus[s] = sn.slots[k + 1];
      g.slotTapMat[s] = sn.slots[k + 2];
      g.slotLatch[s] = sn.slots[k + 3];
    }
    g.wakeAllChunks();
    for (const e of sn.entities) this.entities.push(cloneEntity(e));
    remarkHouses(g, this.entities);
    return true;
  }

  public serialize(name: string, id: string): SaveSlot {
    const u8ToB64 = (arr: Uint8Array) => {
      let str = '';
      for (let i = 0; i < arr.length; i += 8192) {
        str += String.fromCharCode(...arr.subarray(i, i + 8192));
      }
      return btoa(str);
    };
    const u16ToB64 = (arr: Uint16Array) => u8ToB64(new Uint8Array(arr.buffer));
    const f32ToB64 = (arr: Float32Array) => u8ToB64(new Uint8Array(arr.buffer));

    const tempF32 = new Float32Array(this.grid.size);
    const lifeU16 = new Uint16Array(this.grid.size);
    const busArr = new Uint8Array(this.grid.size);
    const tapArr = new Uint8Array(this.grid.size);

    for (let i = 0; i < this.grid.size; i++) {
      tempF32[i] = heatQToCelsius(this.grid.heat[i]);
      lifeU16[i] = this.grid.data[i];
      const s = this.grid.cellToSlot[i];
      if (s !== -1) {
        busArr[i] = this.grid.slotBus[s];
        tapArr[i] = this.grid.slotTapMat[s];
      }
    }

    return {
      id,
      name,
      savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      width: this.grid.width,
      height: this.grid.height,
      typeB64: u8ToB64(this.grid.type),
      tempB64: f32ToB64(tempF32),
      lifeB64: u16ToB64(lifeU16),
      busB64: u8ToB64(busArr),
      tapMatB64: u8ToB64(tapArr),
      partB64: u8ToB64(this.grid.seed.map((v, i) => (isShapedPlant(this.grid.type[i]) && v >= PART_MIN ? v : 0))),
      scene: this.scene,
      store: (({ x, floor, need, ...kept }) => structuredClone(kept))(storeOf(this.grid)),
      entities: this.entities.map(cloneEntity),
    };
  }

  public deserialize(slot: SaveSlot): void {
    setWeatherMode(this.grid, slot.weather ?? 'auto');
    this.labels = [];
    const b64ToU8 = (b64: string) => {
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return arr;
    };

    if (this.grid.width !== slot.width || this.grid.height !== slot.height) {
      // some maps (the village) are wider than any of the standard sizes
      this.resizeDims(slot.width, slot.height);
    }
    this.clear();
    this.scene = slot.scene;

    const tArr = b64ToU8(slot.typeB64);
    const tempBytes = b64ToU8(slot.tempB64);
    const tempF32 = new Float32Array(tempBytes.buffer);
    const lifeBytes = b64ToU8(slot.lifeB64);
    const lifeU16 = new Uint16Array(lifeBytes.buffer);
    const busArr = b64ToU8(slot.busB64);
    const tapArr = b64ToU8(slot.tapMatB64);

    const len = Math.min(this.grid.size, tArr.length);
    for (let i = 0; i < len; i++) {
      const id = tArr[i];
      this.grid.type[i] = id;
      this.grid.heat[i] = celsiusToHeatQ(tempF32[i]);
      this.grid.data[i] = Math.min(255, lifeU16[i]);

      if (id === MAT.PORTAL_A || id === MAT.PORTAL_B) {
        this.grid.mayHavePortals = true;
      }

      if (this.grid.needsPersistentSparseSlot(id) || busArr[i] > 0 || tapArr[i] > 0) {
        const s = this.grid.ensureSparseSlot(i);
        this.grid.slotBus[s] = busArr[i];
        this.grid.slotTapMat[s] = tapArr[i];
      }
    }

    if (slot.partB64) {
      const parts = b64ToU8(slot.partB64);
      for (let i = 0; i < len; i++) if (parts[i] >= PART_MIN) this.grid.seed[i] = parts[i];
    }

    this.grid.wakeAllChunks();
    Object.assign(storeOf(this.grid), structuredClone(slot.store ?? {}));
    this.entities.length = 0;
    for (const e of slot.entities) {
      this.entities.push(cloneEntity(e));
    }
    remarkHouses(this.grid, this.entities);
  }
}
