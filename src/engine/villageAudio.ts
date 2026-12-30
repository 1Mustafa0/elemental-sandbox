/**
 * What the village sounds like: work, steps, daily life and the sky over it, played from real
 * recordings. Paced by real time, so fast-forward does not pile sounds up.
 */
import type { BodyState, Entity } from '../types/sandbox';
import { H_PELVIS } from './bodies';
import { sandboxAudio } from './audio';
import type { Grid } from './grid';
import { line, trainAt } from './humanRail';
import { isNight, type Store } from './humanTown';
import { SAMPLES } from './soundSamples';
import { climate, strikeAt } from './weather';

type Name = keyof typeof SAMPLES;
type Out = (pan: number) => AudioNode;

const last: Record<string, number> = {};
/** True at most once every `gap` seconds for each kind of sound. */
const due = (key: string, gap: number): boolean => {
  const t = performance.now() / 1000;
  if (t - (last[key] ?? 0) < gap) return false;
  last[key] = t;
  return true;
};
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

const decoded: Partial<Record<Name, AudioBuffer[]>> = {};
const asked = new Set<Name>();

/** The recordings of one kind; unpacked the first time they are wanted, so silent until ready. */
function clips(ctx: AudioContext, name: Name): AudioBuffer[] {
  if (!asked.has(name)) {
    asked.add(name);
    const list: AudioBuffer[] = (decoded[name] = []);
    for (const text of SAMPLES[name]) {
      const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
      ctx.decodeAudioData(bytes.buffer, (buf) => list.push(buf), () => {});
    }
  }
  return decoded[name]!;
}

/** One of the recordings, never twice at quite the same pitch. */
function play(ctx: AudioContext, out: AudioNode, name: Name, vol: number, delay = 0) {
  const list = clips(ctx, name);
  if (!list.length) return;
  const src = ctx.createBufferSource();
  src.buffer = list[(Math.random() * list.length) | 0];
  src.playbackRate.value = rnd(0.93, 1.07);
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(g);
  g.connect(out);
  src.start(ctx.currentTime + delay);
}

// ---- rain, wind and the like: recordings that go round, and fade out when no longer asked for ----

const loops: Partial<Record<Name, GainNode>> = {};

function loop(ctx: AudioContext, out: AudioNode, name: Name, vol: number) {
  let gain = loops[name];
  if (!gain) {
    if (vol <= 0) return;
    const buf = clips(ctx, name)[0];
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    // step over the silence an MP3 carries at both ends
    src.loopStart = 0.1;
    src.loopEnd = buf.duration - 0.1;
    gain = loops[name] = ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain);
    gain.connect(out);
    src.start();
  }
  const now = ctx.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setTargetAtTime(vol, now, 0.4);
  gain.gain.setTargetAtTime(0, now + 0.4, 0.3);
}

// ---- the work in hand ----

/** For each goal: what is heard while at it, how loud, and how often. */
const JOBS: Partial<Record<string, [Name, number, number]>> = {
  wood: ['chop', 0.3, 0.7],
  mine: ['pick', 0.22, 0.7], tunnel: ['pick', 0.22, 0.7], bore: ['pick', 0.22, 0.7], haul: ['step', 0.15, 0.6],
  dig: ['grass', 0.2, 0.8], grade: ['grass', 0.2, 0.8], mend: ['grass', 0.2, 0.8], bury: ['grass', 0.2, 1],
  build: ['hammer', 0.22, 0.6], repair: ['hammer', 0.22, 0.6], renovate: ['hammer', 0.22, 0.6], project: ['hammer', 0.22, 0.65],
  raise: ['hammer', 0.22, 0.65], pave: ['pick', 0.14, 0.8], bridge: ['hammer', 0.22, 0.65],
  sow: ['grass', 0.16, 1], farm: ['grass', 0.16, 1], plant: ['grass', 0.16, 1],
  reap: ['grass', 0.22, 0.8], harvest: ['grass', 0.22, 0.8], forage: ['grass', 0.14, 1], clear: ['grass', 0.2, 0.8],
  fish: ['splash', 0.2, 2.4], douse: ['splash', 0.3, 0.8],
  craft: ['anvil', 0.18, 1], invent: ['anvil', 0.15, 1.4],
  eat: ['eat', 0.22, 1.2], bread: ['eat', 0.22, 1.2], drink: ['drink', 0.25, 1.3],
};

const seenX = new Map<number, number>();
const living = new Set<number>();
let wasNight = false;
let lastStrike = -1;
let halted = true;

/** Heard once every couple of ticks while the world runs. */
export function villageSounds(grid: Grid, entities: readonly Entity[], store: Store, tick: number): void {
  const v = sandboxAudio.voice();
  if (!v) return;
  const { ctx, out } = v;
  const w = grid.width;
  const pan = (x: number) => (x / w) * 1.6 - 0.8;

  const people: Array<{ id: number; b: BodyState; x: number }> = [];
  for (const e of entities) {
    const b = e.body;
    if (b?.kind === 'human') people.push({ id: e.id, b, x: b.pts[H_PELVIS].x });
  }

  sky(ctx, out, grid, tick, people.length > 0);
  if (people.length === 0) {
    living.clear();
    seenX.clear();
    return;
  }
  life(ctx, out, people, pan);

  const night = isNight(tick);
  const rainy = climate(grid, tick, true).power > 0.1;
  if (wasNight && !night) play(ctx, out(rnd(-0.5, 0.5)), 'rooster', 0.25);
  wasNight = night;
  loop(ctx, out(0), 'crickets', night && !rainy ? 0.07 : 0);
  if (!night && !rainy && due('bird', rnd(5, 11))) play(ctx, out(rnd(-0.9, 0.9)), 'bird', 0.14);

  if (store.hearth && store.hearth.lit > 0 && due('hearth', 3.2)) play(ctx, out(pan(store.hearth.x)), 'fire', 0.16);

  const l = line(store);
  if (l) {
    const at = trainAt(l, tick);
    const o = out(pan(at.x));
    if (halted && !at.halt) play(ctx, o, 'whistle', 0.22);
    halted = !!at.halt;
    if (!at.halt && due('chug', 0.45)) play(ctx, o, 'step', 0.18);
  }
}

function sky(ctx: AudioContext, out: Out, grid: Grid, tick: number, lived: boolean): void {
  const c = climate(grid, tick, lived);
  loop(ctx, out(0), 'rain', c.sky === 'rain' ? c.power * (c.storm ? 0.4 : 0.25) : 0);
  const blowing = c.storm || c.sky === 'snow' ? Math.abs(c.wind) * Math.max(0.3, c.power) : 0;
  loop(ctx, out(0), 'wind', blowing * 0.25);

  // thunder follows the same stroke that is drawn
  if (c.storm) clips(ctx, 'thunder');
  const strike = c.storm ? strikeAt(tick, grid.width) : undefined;
  if (strike && strike.age < 14 && strike.seed !== lastStrike) {
    lastStrike = strike.seed;
    play(ctx, out((strike.x / grid.width) * 1.6 - 0.8), 'thunder', 0.6, 0.15);
  }
}

function life(ctx: AudioContext, out: Out, people: Array<{ id: number; b: BodyState; x: number }>, pan: (x: number) => number): void {
  // a death tolls
  for (const p of people) {
    if (p.b.alive) living.add(p.id);
    else if (living.delete(p.id)) for (let i = 0; i < 3; i++) play(ctx, out(pan(p.x)), 'bell', 0.25, i * 1.4);
  }

  const awake = people.filter((p) => p.b.alive && !p.b.indoors);
  const walkers: typeof awake = [];
  for (const p of awake) {
    const before = seenX.get(p.id);
    if (before !== undefined && Math.abs(p.x - before) > 0.04 && p.b.groundTimer < 6 && !p.b.swim) walkers.push(p);
    seenX.set(p.id, p.x);
  }
  const any = <T,>(list: T[]): T | undefined => list[(Math.random() * list.length) | 0];

  const walker = any(walkers);
  if (walker && due('step', Math.max(0.22, 0.4 / Math.sqrt(walkers.length))))
    play(ctx, out(pan(walker.x)), 'step', 0.09);

  // each kind of work keeps its own beat, however many are at it
  for (const p of awake) {
    if (p.b.act !== 'work') continue;
    const job = JOBS[p.b.goal ?? ''];
    if (job && due('job-' + job[0], job[2] * rnd(0.85, 1.2))) play(ctx, out(pan(p.x)), job[0], job[1]);
  }

  const child = any(awake.filter((p) => p.b.size !== undefined && !p.b.panic));
  if (child && due('giggle', rnd(15, 30))) play(ctx, out(pan(child.x)), 'laugh', 0.14);

  const sleeper = any(people.filter((p) => p.b.alive && p.b.act === 'sleep'));
  if (sleeper && due('snore', rnd(6, 10))) play(ctx, out(pan(sleeper.x)), 'snore', 0.1);

  const cheering = awake.filter((p) => p.b.act === 'cheer');
  if (cheering.length && due('cheer', 4.5)) play(ctx, out(pan(cheering[0].x)), 'crowd', 0.3);
}
