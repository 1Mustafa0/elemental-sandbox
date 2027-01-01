/** Length of a day and a night. On its own so weather and village can both read it without importing each other. */
export const CYCLE = 14400;
/** How much of each season's day is light: long in summer, short in winter. */
const LIGHT = [0.75, 0.8, 0.7, 0.62];
export const dayLength = (tick: number): number => Math.round(CYCLE * LIGHT[Math.floor(tick / CYCLE) % 4]);
/** The first spring day and its night. */
export const DAY_TICKS = dayLength(0);
export const NIGHT_TICKS = CYCLE - DAY_TICKS;

/** 0 new moon, 0.25 first quarter, 0.5 full, 0.75 last quarter: one step further each day. */
export const moonPhase = (tick: number): number => ((Math.floor(tick / CYCLE) + 1) % 8) / 8;
/** How much of the moon's face is lit, 0..1. */
export const moonLight = (phase: number): number => (1 - Math.cos(2 * Math.PI * phase)) / 2;

/** The last stretch of daylight, when work is over and people sit together. */
export const isEvening = (tick: number): boolean => tick % CYCLE > dayLength(tick) * 0.6 && tick % CYCLE < dayLength(tick);
