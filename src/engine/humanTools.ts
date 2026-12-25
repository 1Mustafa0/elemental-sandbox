import type { BodyState } from '../types/sandbox';

/**
 * Hand tools, crafted from what has been gathered: wooden ones first, stone ones once the village
 * has worked out how. Each makes its own job go further.
 */

export type Tool = 'axe' | 'hoe' | 'shovel' | 'pick';
const ORDER: Tool[] = ['axe', 'hoe', 'shovel', 'pick'];

/** 0 none, 1 wooden, 2 stone. */
export const tier = (b: BodyState, tool: Tool): number => b[tool] ?? 0;

export const COST = { wooden: { wood: 2, stone: 0 }, stone: { wood: 1, stone: 1 } };

/** What to make next, or null when the kit is as good as it can be made. */
export function nextTool(b: BodyState, knowsStone: boolean, housed: boolean, stoneToHand: boolean): { tool: Tool; level: 1 | 2 } | null {
  // without a home only the axe is worth the delay: it speeds the building
  if (tier(b, 'axe') === 0) return { tool: 'axe', level: 1 };
  if (!housed) return null;
  for (const tool of ORDER) if (tier(b, tool) === 0) return { tool, level: 1 };
  if (knowsStone && stoneToHand) for (const tool of ORDER) if (tier(b, tool) === 1) return { tool, level: 2 };
  return null;
}

/** Timber brought back by one trip. */
export const woodLoad = (b: BodyState): number => [2, 3, 5][tier(b, 'axe')];
/** Stone brought back by one trip: bare hands can only manage a lump. */
export const stoneLoad = (b: BodyState): number => [1, 3, 5][tier(b, 'pick')];
/** Throws of earth from one bout of digging. */
export const earthLoad = (b: BodyState): number => [2, 3, 4][tier(b, 'shovel')];
