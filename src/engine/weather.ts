import { dayLength } from './dayTicks';
import { MAT } from '../types/sandbox';
import type { Grid } from './grid';
import type { XorShift32 } from './rng';
import { DAY_TICKS, NIGHT_TICKS } from './dayTicks';

/** What the player has asked for. Auto follows the seasons of a lived-in world. */
export type WeatherMode = 'auto' | 'clear' | 'rain' | 'storm' | 'winter';
export type Sky = 'clear' | 'rain' | 'snow';
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;

const SEASON_TICKS = DAY_TICKS + NIGHT_TICKS;
const modes = new WeakMap<Grid, WeatherMode>();

export const weatherMode = (grid: Grid): WeatherMode => modes.get(grid) ?? 'auto';
const chosen = new WeakMap<Grid, number>();
/** `tick` is when the player chose it, so the new weather can come on gradually. */
export const setWeatherMode = (grid: Grid, mode: WeatherMode, tick?: number): void => {
  modes.set(grid, mode);
  if (tick !== undefined) chosen.set(grid, tick);
};

export const seasonOf = (tick: number): (typeof SEASONS)[number] => SEASONS[Math.floor(tick / SEASON_TICKS) % 4];

/** The sky right now. An empty sandbox stays dry unless the player asks otherwise. */
export function skyAt(mode: WeatherMode, tick: number, lived: boolean): Sky {
  if (mode === 'clear') return 'clear';
  if (mode === 'rain' || mode === 'storm') return 'rain';
  if (mode === 'winter') return 'snow';
  if (!lived) return 'clear';
  const season = seasonOf(tick);
  const t = tick % SEASON_TICKS;
  if (season === 'Winter') return 'snow';
  if (season === 'Spring') return t >= 12000 && t < 13200 ? 'rain' : 'clear';
  if (season === 'Autumn') return t % 3600 < 1400 ? 'rain' : 'clear';
  return 'clear';
}

/** The weather in full: how hard it is coming down and what it has left on the ground. All 0..1. */
export interface Climate {
  sky: Sky;
  storm: boolean;
  /** how hard rain or snow is falling: it starts and ends gently */
  power: number;
  /** clouds gather before the first drop and linger after the last */
  cloud: number;
  /** -1 blowing left to 1 blowing right */
  wind: number;
  /** snow lying, which builds up through the winter and melts after it */
  snow: number;
  /** water standing in the hollows, which dries in the sun */
  wet: number;
  /** a rainbow as the sun comes out */
  bow: number;
  /** summer sun */
  hot: boolean;
}

/** Rain in the turning seasons, as [start, end, storm] within the season's day. */
function showers(season: string): Array<[number, number, boolean]> {
  if (season === 'Spring') return [[12000, 13200, false]];
  if (season === 'Autumn') {
    const out: Array<[number, number, boolean]> = [];
    for (let at = 0; at < SEASON_TICKS; at += 3600) out.push([at, at + 1400, at === 3600]);
    return out;
  }
  return [];
}

const clamp = (v: number): number => Math.max(0, Math.min(1, v));

export function climate(grid: Grid, tick: number, lived: boolean): Climate {
  const mode = weatherMode(grid);
  const sky = skyAt(mode, tick, lived);
  const gust = Math.sin(tick / 710) * 0.6 + Math.sin(tick / 233) * 0.25;
  const out: Climate = { sky, storm: false, power: 0, cloud: 0, wind: gust, snow: 0, wet: 0, bow: 0, hot: false };
  if (mode !== 'auto') {
    const since = tick - (chosen.get(grid) ?? -1e9);
    out.storm = mode === 'storm';
    out.power = sky === 'clear' ? 0 : clamp(0.15 + since / 400);
    out.cloud = sky === 'clear' ? 0 : clamp(since / 250);
    out.snow = sky === 'snow' ? clamp(since / 2500) : 0;
    out.wet = sky === 'rain' ? clamp(since / 900) : 0;
  } else if (lived) {
    const season = seasonOf(tick);
    const t = tick % SEASON_TICKS;
    out.hot = season === 'Summer';
    if (season === 'Winter') {
      out.power = clamp(0.2 + t / 600) * clamp((SEASON_TICKS - t) / 600 + 0.2);
      out.cloud = clamp(t / 400);
      out.snow = clamp(t / 3000);
    } else if (season === 'Spring' && tick >= SEASON_TICKS * 4) {
      // last winter's snow thaws, leaving the ground wet
      out.snow = clamp(1 - t / 2500);
      out.wet = t < 4000 ? clamp(1 - (t - 2000) / 2000) * clamp(t / 800) : 0;
    }
    for (const [from, to, storm] of showers(season)) {
      if (t >= from && t < to) {
        out.power = clamp(0.2 + Math.min(t - from, to - t) / 300);
        out.storm = storm;
      }
      out.cloud = Math.max(out.cloud, clamp(Math.min(t - (from - 600), to + 500 - t) / 500));
      out.wet = Math.max(out.wet, t >= from && t < to ? clamp((t - from) / 700) : t >= to ? clamp(1 - (t - to) / 1800) : 0);
      // a rainbow needs the sun: none after dusk sets in
      if (t >= to && t < to + 700 && !storm && t < dayLength(tick) - 900) out.bow = Math.max(out.bow, clamp(Math.min(t - to, to + 700 - t) / 200));
    }
  }
  if (out.storm) out.wind = (gust >= 0 ? 1 : -1) * (0.75 + Math.abs(gust) * 0.3);
  return out;
}

export interface Strike { x: number; age: number; seed: number }

/** Lightning in a storm: at most one stroke in each few seconds, the same for eye and land. */
export function strikeAt(tick: number, width: number): Strike | undefined {
  const slot = Math.floor(tick / 150);
  const seed = Math.imul(slot + 11, 0x9e3779b1) >>> 3;
  if (seed % 3 !== 0) return undefined;
  return { x: seed % width, age: tick - slot * 150, seed };
}

const isAir = (id: number): boolean => id === MAT.EMPTY || id === MAT.SMOKE || id === MAT.STEAM;

function timberNear(grid: Grid, x: number, y: number): boolean {
  for (let cy = Math.max(0, y - 10); cy < Math.min(grid.height, y + 30); cy++) {
    for (let cx = Math.max(0, x - 16); cx <= Math.min(grid.width - 1, x + 16); cx++) {
      if (grid.type[cy * grid.width + cx] === MAT.WOOD) return true;
    }
  }
  return false;
}

/** A stroke of lightning comes down on the highest thing in its column; a tree may catch. */
export function lightningStrike(grid: Grid, rng: XorShift32, x: number): void {
  const w = grid.width;
  for (let y = 0; y < grid.height; y++) {
    const id = grid.type[y * w + x];
    if (isAir(id)) continue;
    // only a lone tree takes light: one beside timber would cost the village its homes
    if (id === MAT.TREE && y > 0 && !timberNear(grid, x, y)) {
      grid.setCell(x, y - 1, MAT.FIRE, rng);
      grid.wakeCell(x, y - 1);
    }
    return;
  }
}

/**
 * Rain or snow reaching whatever is open to the sky: it puts out flames and smouldering
 * timber and wets dry soil. No water cells are made, so the world never floods.
 */
export function precipitate(grid: Grid, rng: XorShift32, power = 1): void {
  const w = grid.width;
  const drops = Math.ceil(w * 0.15 * Math.max(0.2, power));
  for (let n = 0; n < drops; n++) {
    const x = rng.nextInt(w);
    for (let y = 0; y < grid.height; y++) {
      const i = y * w + x;
      const id = grid.type[i];
      if (isAir(id)) continue;
      if (id === MAT.FIRE || id === MAT.BLUE_FIRE) {
        grid.setCell(x, y, MAT.EMPTY, rng);
        grid.wakeCell(x, y);
        continue;
      }
      if ((id === MAT.WOOD || id === MAT.TREE) && grid.data[i] > 0) {
        grid.data[i] = 0;
        grid.heat[i] = grid.ambientHeatQ;
        grid.wakeCell(x, y);
      } else if (id === MAT.SOIL) {
        grid.setCell(x, y, MAT.WET_SOIL, rng);
        grid.wakeCell(x, y);
      }
      break;
    }
  }
}
