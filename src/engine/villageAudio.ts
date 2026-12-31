/**
 * The sound of building and mining, played from real recordings. Paced by real time, so fast-forward does not pile sounds up.
 */
import type { Entity } from '../types/sandbox';
import { H_PELVIS } from './bodies';
import { sandboxAudio } from './audio';
import type { Grid } from './grid';
import { SAMPLES } from './soundSamples';

type Name = keyof typeof SAMPLES;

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

/** The village is heard softly, as from a little way off. */
const LEVEL = 0.45;

/** One of the recordings, never twice at quite the same pitch. */
function play(ctx: AudioContext, out: AudioNode, name: Name, vol: number, delay = 0) {
  const list = clips(ctx, name);
  if (!list.length) return;
  const src = ctx.createBufferSource();
  src.buffer = list[(Math.random() * list.length) | 0];
  src.playbackRate.value = rnd(0.93, 1.07);
  const g = ctx.createGain();
  g.gain.value = vol * LEVEL;
  src.connect(g);
  g.connect(out);
  src.start(ctx.currentTime + delay);
}

// ---- the work in hand ----

const hammering: [Name, number, number] = ['hammer', 0.22, 0.65];
const mining: [Name, number, number] = ['pick', 0.22, 0.7];

/** For each goal: what is heard while at it, how loud, and how often. */
const JOBS: Partial<Record<string, [Name, number, number]>> = {
  build: hammering, repair: hammering, renovate: hammering, project: hammering, raise: hammering, rig: hammering, lay: hammering, bridge: hammering, pave: hammering,
  mine: mining, tunnel: mining, bore: mining,
};

/** Heard once every couple of ticks while the world runs. */
export function villageSounds(grid: Grid, entities: readonly Entity[]): void {
  const v = sandboxAudio.voice();
  if (!v) return;
  const { ctx, out } = v;
  // each kind of work keeps its own beat, however many are at it
  for (const e of entities) {
    const b = e.body;
    if (b?.kind !== 'human' || !b.alive || b.act !== 'work') continue;
    const job = JOBS[b.goal ?? ''];
    if (job && due(job[0], job[2] * rnd(0.85, 1.2))) play(ctx, out((b.pts[H_PELVIS].x / grid.width) * 1.6 - 0.8), job[0], job[1]);
  }
}
