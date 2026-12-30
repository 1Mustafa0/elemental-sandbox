/**
 * What the village sounds like: work, steps, voices and daily life, and the sky over it.
 * All made on the spot with WebAudio. Paced by real time, so fast-forward does not pile sounds up.
 */
import type { BodyState, Entity } from '../types/sandbox';
import { H_PELVIS } from './bodies';
import { sandboxAudio } from './audio';
import type { Grid } from './grid';
import { line, trainAt } from './humanRail';
import { isNight, type Store } from './humanTown';
import { climate, strikeAt } from './weather';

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

let noiseBuf: AudioBuffer | null = null;
function noiseSource(ctx: AudioContext): AudioBufferSourceNode {
  if (!noiseBuf || noiseBuf.sampleRate !== ctx.sampleRate) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  return src;
}

/** A note sliding from one pitch to another, dying away. */
function tone(ctx: AudioContext, out: AudioNode, at: number, from: number, to: number, dur: number, vol: number, type: OscillatorType = 'sine', attack = 0.008) {
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(out);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

/** A puff of filtered noise. */
function puff(ctx: AudioContext, out: AudioNode, at: number, freq: number, dur: number, vol: number, type: BiquadFilterType = 'bandpass', q = 1, attack = 0.005) {
  const t = ctx.currentTime + at;
  const src = noiseSource(ctx);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f);
  f.connect(g);
  g.connect(out);
  src.start(t, Math.random() * 1.5);
  src.stop(t + dur + 0.02);
}

/** A voice saying nothing in any language: a few short vowels. */
function chatter(ctx: AudioContext, out: AudioNode, pitch: number, syllables: number, vol: number) {
  let at = 0;
  for (let i = 0; i < syllables; i++) {
    const t = ctx.currentTime + at;
    const dur = rnd(0.07, 0.15);
    const osc = ctx.createOscillator();
    const vowel = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(pitch * rnd(0.85, 1.2), t);
    osc.frequency.linearRampToValueAtTime(pitch * rnd(0.8, 1.15), t + dur);
    vowel.type = 'bandpass';
    vowel.frequency.value = [450, 650, 900, 1250, 1700][(Math.random() * 5) | 0];
    vowel.Q.value = 4;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(vowel);
    vowel.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.02);
    at += dur + rnd(0.01, 0.07);
  }
}

// ---- rain and wind: two noise loops that fade out by themselves when no longer asked for ----

const loops: Record<string, { gain: GainNode; filter: BiquadFilterNode }> = {};

function loop(ctx: AudioContext, out: AudioNode, key: string, type: BiquadFilterType, freq: number, vol: number) {
  let l = loops[key];
  if (!l) {
    if (vol <= 0) return;
    const src = noiseSource(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = 0.6;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start();
    l = loops[key] = { gain, filter };
  }
  const now = ctx.currentTime;
  l.filter.frequency.setTargetAtTime(freq, now, 0.4);
  l.gain.gain.cancelScheduledValues(now);
  l.gain.gain.setTargetAtTime(vol, now, 0.2);
  l.gain.gain.setTargetAtTime(0, now + 0.4, 0.25);
}

// ---- the work in hand ----

type Job = (ctx: AudioContext, out: AudioNode) => void;

const chop: Job = (c, o) => {
  tone(c, o, 0, 190, 90, 0.11, 0.09, 'triangle', 0.003);
  puff(c, o, 0, 1500, 0.05, 0.07, 'bandpass', 1.5);
};
const pick: Job = (c, o) => {
  const f = rnd(1900, 2500);
  tone(c, o, 0, f, f * 0.98, 0.16, 0.028, 'sine', 0.002);
  tone(c, o, 0, f * 1.52, f * 1.5, 0.09, 0.012, 'sine', 0.002);
  puff(c, o, 0, 3200, 0.03, 0.05, 'highpass');
};
const hammer: Job = (c, o) => {
  tone(c, o, 0, rnd(300, 360), 170, 0.08, 0.07, 'square', 0.002);
  puff(c, o, 0, 900, 0.05, 0.05);
};
const soil: Job = (c, o) => puff(c, o, 0, rnd(500, 800), 0.18, 0.05, 'lowpass', 0.7, 0.04);
const leaves: Job = (c, o) => {
  for (let i = 0; i < 3; i++) puff(c, o, i * 0.06, rnd(3000, 5000), 0.05, 0.022, 'highpass');
};
const splash: Job = (c, o) => {
  puff(c, o, 0, 1800, 0.22, 0.06, 'bandpass', 0.8, 0.01);
  tone(c, o, 0.02, 500, 900, 0.07, 0.02);
};
const plop: Job = (c, o) => tone(c, o, 0, 320, 760, 0.09, 0.05);
const anvil: Job = (c, o) => {
  tone(c, o, 0, 1150, 1140, 0.35, 0.025, 'sine', 0.002);
  tone(c, o, 0, 2870, 2850, 0.2, 0.012, 'sine', 0.002);
};
const crunch: Job = (c, o) => {
  for (let i = 0; i < 3; i++) puff(c, o, i * 0.16, rnd(900, 1600), 0.06, 0.035, 'bandpass', 2);
};
const gulp: Job = (c, o) => {
  for (let i = 0; i < 3; i++) tone(c, o, i * 0.17, 260, 480, 0.08, 0.035);
};
const millstone: Job = (c, o) => puff(c, o, 0, 220, 0.5, 0.07, 'lowpass', 1, 0.12);

/** For each goal: what is heard while working at it, and how often. */
const JOBS: Partial<Record<string, [Job, number]>> = {
  wood: [chop, 0.55],
  mine: [pick, 0.5], tunnel: [pick, 0.5], bore: [pick, 0.5], haul: [pick, 0.6],
  dig: [soil, 0.6], grade: [soil, 0.6], mend: [soil, 0.6], bury: [soil, 0.8],
  build: [hammer, 0.45], repair: [hammer, 0.45], renovate: [hammer, 0.45], project: [hammer, 0.5],
  raise: [hammer, 0.5], pave: [hammer, 0.6], bridge: [hammer, 0.5],
  sow: [soil, 0.8], farm: [soil, 0.8], plant: [soil, 0.8],
  reap: [leaves, 0.6], harvest: [leaves, 0.6], forage: [leaves, 0.7], clear: [leaves, 0.6],
  fish: [plop, 2.2], douse: [splash, 0.7],
  craft: [anvil, 0.8], invent: [anvil, 1.1],
  mill: [millstone, 0.6], grind: [millstone, 0.6],
  eat: [crunch, 0.8], bread: [crunch, 0.8], drink: [gulp, 0.9],
};

const seenX = new Map<number, number>();
const living = new Set<number>();
let known = new Set<number>();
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
    known = new Set();
    living.clear();
    seenX.clear();
    return;
  }
  life(ctx, out, people, pan);

  const night = isNight(tick);
  const rainy = climate(grid, tick, true).power > 0.1;
  if (wasNight && !night) crow(ctx, out(rnd(-0.5, 0.5)));
  wasNight = night;
  if (!rainy) {
    if (!night && due('bird', rnd(1.6, 5))) {
      const o = out(rnd(-0.9, 0.9));
      const f = rnd(2600, 4200);
      for (let i = 0, n = 2 + ((Math.random() * 3) | 0); i < n; i++) tone(ctx, o, i * 0.11, f, f * rnd(0.75, 1.3), 0.08, 0.014);
    }
    if (night && due('cricket', rnd(0.7, 1.6))) {
      const o = out(rnd(-0.9, 0.9));
      for (let i = 0; i < 4; i++) tone(ctx, o, i * 0.045, 4600, 4550, 0.03, 0.007);
    }
  }

  if (store.hearth && store.hearth.lit > 0 && due('hearth', rnd(0.12, 0.4)))
    puff(ctx, out(pan(store.hearth.x)), 0, rnd(1500, 3500), 0.03, 0.025, 'bandpass', 2);
  if (store.mill && due('mill', 2.6)) {
    const o = out(pan(store.mill.x));
    tone(ctx, o, 0, 130, 175, 0.35, 0.012, 'sawtooth', 0.12);
    puff(ctx, o, 0.4, 300, 0.25, 0.025, 'lowpass', 1, 0.08);
  }

  const l = line(store);
  if (l) {
    const at = trainAt(l, tick);
    const o = out(pan(at.x));
    if (halted && !at.halt) {
      // pulling out: two notes of the whistle
      for (const f of [587, 740]) tone(ctx, o, 0, f, f * 0.99, 0.9, 0.035, 'triangle', 0.08);
      puff(ctx, o, 0, 2500, 0.9, 0.03, 'highpass', 1, 0.1);
    }
    halted = !!at.halt;
    if (!at.halt && due('chug', 0.28)) puff(ctx, o, 0, 420, 0.16, 0.07, 'bandpass', 0.9, 0.02);
  }
}

function crow(ctx: AudioContext, o: AudioNode): void {
  // cock-a-doodle-doo: three short calls and a long falling one
  for (const [at, a, b, dur] of [[0, 620, 780, 0.14], [0.18, 700, 820, 0.12], [0.33, 850, 980, 0.2], [0.58, 1000, 620, 0.55]]) {
    tone(ctx, o, at, a, b, dur, 0.025, 'sawtooth', 0.03);
  }
}

function sky(ctx: AudioContext, out: Out, grid: Grid, tick: number, lived: boolean): void {
  const c = climate(grid, tick, lived);
  const rain = c.sky === 'rain' ? c.power : 0;
  loop(ctx, out(0), 'rain', 'bandpass', c.storm ? 1900 : 2600, rain * (c.storm ? 0.13 : 0.08));
  const blowing = c.storm || c.sky === 'snow' ? Math.abs(c.wind) * Math.max(0.3, c.power) : 0;
  loop(ctx, out(c.wind * 0.3), 'wind', 'lowpass', 260 + Math.abs(c.wind) * 320, blowing * 0.14);

  if (rain > 0.1 && due('drop', rnd(0.04, 0.14))) puff(ctx, out(rnd(-1, 1)), 0, rnd(1800, 5000), 0.025, 0.018 * rain, 'bandpass', 5);

  // thunder follows the same stroke that is drawn
  const strike = c.storm ? strikeAt(tick, grid.width) : undefined;
  if (strike && strike.age < 14 && strike.seed !== lastStrike) {
    lastStrike = strike.seed;
    const o = out((strike.x / grid.width) * 1.6 - 0.8);
    puff(ctx, o, 0.12, 2500, 0.12, 0.14, 'highpass', 0.7);
    puff(ctx, o, 0.16, 380, 1.1, 0.3, 'lowpass', 0.7, 0.04);
    puff(ctx, o, 0.6, 170, 2.2, 0.22, 'lowpass', 0.7, 0.25);
  }
}

function life(ctx: AudioContext, out: Out, people: Array<{ id: number; b: BodyState; x: number }>, pan: (x: number) => number): void {
  // a child nobody has seen before cries; a death tolls
  const first = known.size === 0;
  for (const p of people) {
    if (!known.has(p.id)) {
      known.add(p.id);
      if (!first && p.b.size !== undefined && p.b.alive) {
        const o = out(pan(p.x));
        for (let i = 0; i < 3; i++) tone(ctx, o, i * 0.42, 430, 620 - i * 30, 0.34, 0.03, 'sawtooth', 0.06);
      }
    }
    if (p.b.alive) living.add(p.id);
    else if (living.delete(p.id)) {
      const o = out(pan(p.x));
      for (let i = 0; i < 3; i++) {
        tone(ctx, o, i * 0.9, 330, 328, 1.3, 0.045);
        tone(ctx, o, i * 0.9, 792, 788, 0.8, 0.012);
      }
    }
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
  if (walker && due('step', Math.max(0.13, 0.34 / Math.sqrt(walkers.length))))
    puff(ctx, out(pan(walker.x)), 0, rnd(300, 600), 0.05, 0.035, 'lowpass', 1);

  // each kind of work keeps its own beat, however many are at it
  for (const p of awake) {
    if (p.b.act !== 'work') continue;
    const job = JOBS[p.b.goal ?? ''];
    if (job && due('job-' + p.b.goal, job[1] * rnd(0.85, 1.2))) job[0](ctx, out(pan(p.x)));
  }

  const talker = any(awake.filter((p) => p.b.act === 'talk'));
  if (talker && due('talk', rnd(0.5, 1.4))) {
    const child = talker.b.size !== undefined;
    const pitch = child ? rnd(300, 360) : 110 + (talker.id % 6) * 24;
    chatter(ctx, out(pan(talker.x)), pitch, 2 + ((Math.random() * 4) | 0), 0.05);
  }
  const child = any(awake.filter((p) => p.b.size !== undefined && !p.b.panic));
  if (child && due('giggle', rnd(5, 12))) chatter(ctx, out(pan(child.x)), rnd(420, 520), 4, 0.03);

  const scared = any(awake.filter((p) => (p.b.panic ?? 0) > 0 || (p.b.onFire ?? 0) > 0));
  if (scared && due('cry', rnd(0.7, 1.5))) tone(ctx, out(pan(scared.x)), 0, rnd(520, 700), rnd(750, 950), 0.3, 0.035, 'sawtooth', 0.04);

  const sleeper = any(people.filter((p) => p.b.alive && p.b.act === 'sleep'));
  if (sleeper && due('snore', rnd(3.5, 6))) puff(ctx, out(pan(sleeper.x)), 0, 190, 0.9, 0.04, 'bandpass', 3, 0.45);

  const cheering = awake.filter((p) => p.b.act === 'cheer');
  if (cheering.length && due('cheer', 0.9)) {
    const o = out(pan(cheering[0].x));
    for (let i = 0; i < Math.min(4, cheering.length + 1); i++) chatter(ctx, o, rnd(180, 380), 3, 0.028);
    for (let i = 0; i < 6; i++) puff(ctx, o, rnd(0, 0.8), rnd(1200, 2400), 0.035, 0.04, 'bandpass', 2);
  }
}
