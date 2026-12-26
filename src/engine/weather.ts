import { MAT } from '../types/sandbox';
import type { Grid } from './grid';
import type { XorShift32 } from './rng';
import { DAY_TICKS, NIGHT_TICKS } from './humanTown';

/** What the player has asked for. Auto follows the seasons of a lived-in world. */
export type WeatherMode = 'auto' | 'clear' | 'rain' | 'winter';
export type Sky = 'clear' | 'rain' | 'snow';
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;

const SEASON_TICKS = DAY_TICKS + NIGHT_TICKS;
const modes = new WeakMap<Grid, WeatherMode>();

export const weatherMode = (grid: Grid): WeatherMode => modes.get(grid) ?? 'auto';
export const setWeatherMode = (grid: Grid, mode: WeatherMode): void => {
  modes.set(grid, mode);
};

export const seasonOf = (tick: number): (typeof SEASONS)[number] => SEASONS[Math.floor(tick / SEASON_TICKS) % 4];

/** The sky right now. An empty sandbox stays dry unless the player asks otherwise. */
export function skyAt(mode: WeatherMode, tick: number, lived: boolean): Sky {
  if (mode === 'clear') return 'clear';
  if (mode === 'rain') return 'rain';
  if (mode === 'winter') return 'snow';
  if (!lived) return 'clear';
  const season = seasonOf(tick);
  const t = tick % SEASON_TICKS;
  if (season === 'Winter') return 'snow';
  if (season === 'Spring') return t >= 12000 && t < 13200 ? 'rain' : 'clear';
  if (season === 'Autumn') return t % 3600 < 1400 ? 'rain' : 'clear';
  return 'clear';
}

const isAir = (id: number): boolean => id === MAT.EMPTY || id === MAT.SMOKE || id === MAT.STEAM;

/**
 * Rain or snow reaching whatever is open to the sky: it puts out flames and smouldering
 * timber and wets dry soil. No water cells are made, so the world never floods.
 */
export function precipitate(grid: Grid, rng: XorShift32): void {
  const w = grid.width;
  const drops = Math.ceil(w * 0.15);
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
