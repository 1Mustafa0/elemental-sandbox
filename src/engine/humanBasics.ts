/** Small things every part of a person's life shares. */
import { BodyState, Entity } from '../types/sandbox';
import { Grid } from './grid';
import { XorShift32 } from './rng';

export type Goal = 'sow' | 'reap' | 'mill' | 'grind' | 'bread' | 'drink' | 'eat' | 'wood' | 'build' | 'farm' | 'sleep' | 'shelter' | 'visit' | 'help' | 'project' | 'plant' | 'repair' | 'follow' | 'flee' | 'douse' | 'dig' | 'invent' | 'clear' | 'craft' | 'store' | 'harvest' | 'bridge' | 'mine' | 'haul' | 'heal' | 'warm' | 'bury' | 'mourn' | 'pave' | 'tunnel' | 'climb' | 'drop' | 'cart' | 'raise' | 'deliver' | 'mend' | 'order' | 'renovate' | 'feast' | 'assist' | 'bore' | 'grade' | 'forage' | 'fish' | 'rig' | 'lay' | 'forest' | 'post' | 'cure' | 'load' | 'draw' | 'pour' | 'rope' | 'gather' | 'stow' | 'swat' | 'catch' | 'watch';

/** Two kinds of know-how: working timber, and growing things. */
export type Craft = 'craft' | 'green';

/** Practice makes quicker: ticks between strokes of work. */
export const workBeat = (b: BodyState, kind: Craft, base: number): number => base - Math.floor((b[kind] ?? 0) / 10);

export const practise = (b: BodyState, kind: Craft, amount: number): void => {
  b[kind] = Math.min(100, (b[kind] ?? 0) + amount);
};

export interface Axes {
  ux: number;
  uy: number;
}

export function give(b: BodyState): void {
  // a plot that cannot be reached is forgotten
  if (b.goal === 'build' && !b.built) b.home = undefined;
  b.avoid = b.to;
  b.avoidT = 900;
  b.goal = undefined;
  b.to = undefined;
}

/** What a goal in hand has to work with. */
export interface Task {
  ent: Entity;
  // (the dispatcher has already made sure there is somewhere being headed for)
  b: BodyState & { to: number };
  grid: Grid;
  rng: XorShift32;
  people: Entity[];
  x: number;
  y: number;
  p: BodyState['pts'][number];
  beat: number;
  goal: Goal;
}

export type Outcome = 'walk' | 'stay' | 'free';
