import { BedKind, makeBed, soundFamily, STRIKE } from './soundbank';

/** Event counters filled by the engine and drained (and played) by the simulation. */
export const soundEvents = { pump: 0, laser: 0, tesla: 0, door: 0 };

class SandboxAudio {
  private master: DynamicsCompressorNode | null = null;
  private last: Record<string, number> = {};

  /** All sounds go through one compressor so many voices never clip. */
  private dest(ctx: AudioContext): AudioNode {
    if (!this.master) {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 6;
      comp.connect(ctx.destination);
      this.master = comp;
    }
    return this.master;
  }

  private gate(key: string, minGap: number): boolean {
    const t = performance.now() / 1000;
    if (t - (this.last[key] ?? 0) < minGap) return false;
    this.last[key] = t;
    return true;
  }

  private pannerFor(ctx: AudioContext, pan: number): AudioNode {
    const out = this.dest(ctx);
    if (pan === 0 || !ctx.createStereoPanner) return out;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(out);
    return p;
  }

  private ctx: AudioContext | null = null;
  public muted = false;
  private lastToneAt = 0;

  private ensureCtx(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /** Where the village's own sounds are played into, or null while muted. */
  public voice(): { ctx: AudioContext; out: (pan: number) => AudioNode } | null {
    const ctx = this.ensureCtx();
    return ctx ? { ctx, out: (pan) => this.pannerFor(ctx, pan) } : null;
  }

  public playTap(freq = 520, duration = 0.045, volume = 0.04) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastToneAt < 0.03) return;
    this.lastToneAt = now;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + duration);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.dest(ctx));
    osc.start(now);
    osc.stop(now + duration);
  }

  public playSwitch(on: boolean) {
    this.playTap(on ? 680 : 420, 0.06, 0.055);
  }

  /** A nuclear detonation: sharp crack, a falling sub-bass thud and a long rolling rumble. */
  public playNuke() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 2.4);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.32, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.8);
    osc.connect(gain);
    gain.connect(this.dest(ctx));
    osc.start(now);
    osc.stop(now + 2.85);
    for (const [freq, dur, delay, level] of [
      [3200, 0.18, 0, 0.22],
      [700, 1.6, 0.05, 0.26],
      [320, 2.4, 0.5, 0.2],
      [220, 1.8, 1.7, 0.1],
    ]) {
      setTimeout(() => {
        this.lastAmbientAt = 0;
        this.burst(freq, 0.6, dur, level, 'lowpass', 60);
      }, delay * 1000);
    }
  }

  public playBoom(intensity = 1) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115 * Math.min(1.5, intensity), now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.28);

    gain.gain.setValueAtTime(Math.min(0.14, 0.08 * intensity), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

    osc.connect(gain);
    gain.connect(this.dest(ctx));
    osc.start(now);
    osc.stop(now + 0.31);
    // rumbling noise body and a delayed, quieter echo
    this.lastAmbientAt = 0;
    this.burst(900, 0.6, 0.2 + 0.15 * Math.min(2, intensity), Math.min(0.12, 0.05 * intensity), 'lowpass', 120);
    if (intensity >= 0.9) {
      setTimeout(() => {
        this.lastAmbientAt = 0;
        this.burst(500, 0.6, 0.35, 0.035 * Math.min(2, intensity), 'lowpass', 80);
      }, 160);
    }
  }

  private nextPan = 0;
  private noise: AudioBuffer | null = null;
  private lastAmbientAt = 0;

  private burst(freq: number, q: number, dur: number, vol: number, type: BiquadFilterType = 'bandpass', sweepTo = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastAmbientAt < 0.035) return;
    this.lastAmbientAt = now;
    if (!this.noise) {
      const len = Math.floor(ctx.sampleRate * 0.25);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = dur > 0.1; // the noise sample is short; repeat it for long sounds
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, now);
    if (sweepTo > 0) f.frequency.exponentialRampToValueAtTime(sweepTo, now + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.pannerFor(ctx, this.nextPan));
    this.nextPan = 0;
    src.start(now, Math.random() * 0.15);
    src.stop(now + dur + 0.01);
  }

  /** Fire crackle: tiny high-passed pops. `amount` 0..1 scales loudness with how much is burning. */
  public playCrackle(amount = 0.5) {
    this.burst(1800 + Math.random() * 2600, 1.2, 0.03 + Math.random() * 0.03, 0.018 + 0.03 * amount);
  }

  /** Boiling bubble: short rising sine blip. */
  public playBubble() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastAmbientAt < 0.05) return;
    this.lastAmbientAt = now;
    const f = 280 + Math.random() * 380;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 1.9, now + 0.07);
    gain.gain.setValueAtTime(0.03, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    osc.connect(gain);
    gain.connect(this.dest(ctx));
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /** Lightning strike: sharp crack followed by a low rumble. */
  public playThunder() {
    this.lastAmbientAt = 0;
    this.burst(6000, 0.6, 0.09, 0.09, 'highpass', 1500);
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(70, now + 0.03);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.7);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 160;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.dest(ctx));
    osc.start(now);
    osc.stop(now + 0.78);
  }

  /** Water hitting something hot: soft hiss. */
  public playHiss() {
    this.burst(5200, 0.7, 0.16, 0.03, 'highpass', 3000);
  }

  private layers: Partial<Record<BedKind, { gain: GainNode; pan: StereoPannerNode | null }>> = {};
  private beds: Partial<Record<BedKind, AudioBuffer>> = {};

  private bed(ctx: AudioContext, kind: BedKind): AudioBuffer {
    let buf = this.beds[kind];
    if (!buf) {
      const data = makeBed(kind, ctx.sampleRate);
      buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buf.getChannelData(0).set(data);
      this.beds[kind] = buf;
    }
    return buf;
  }

  /**
   * Continuous sound of one material family. `level` 0..1 follows how much is really moving
   * or burning. It fades out by itself if not refreshed, so pause/mute go silent.
   */
  public setLayer(name: BedKind, level: number, pan = 0) {
    if (level <= 0.01 && !this.layers[name]) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    let layer = this.layers[name];
    if (!layer) {
      const src = ctx.createBufferSource();
      src.buffer = this.bed(ctx, name);
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      src.connect(gain);
      if (panner) {
        gain.connect(panner);
        panner.connect(this.dest(ctx));
      } else gain.connect(this.dest(ctx));
      src.start(0, Math.random() * 2);
      layer = this.layers[name] = { gain, pan: panner };
    }
    const MAX: Record<BedKind, number> = { mercury: 0.24, water: 0.14, thick: 0.22, grain: 0.15, pebble: 0.22, snow: 0.09, fire: 0.24, lava: 0.3, gas: 0.08 };
    const now = ctx.currentTime;
    const g = layer.gain.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(Math.min(1, level) * MAX[name], now, 0.08);
    g.setTargetAtTime(0, now + 0.3, 0.12);
    if (layer.pan) layer.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), now, 0.1);
  }

  /** Sound of a material when the player puts it down. */
  public playMaterial(id: number) {
    if (!this.gate('touch', 0.12)) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const kind = soundFamily(id);
    if (kind === 'click') {
      this.playTap(1100, 0.025, 0.03);
      return;
    }
    if (kind === 'metal' || kind === 'glass' || kind === 'wood' || kind === 'stone') {
      const tune = 0.92 + Math.random() * 0.16;
      for (const [freq, decay, level] of STRIKE[kind]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = freq * tune;
        gain.gain.setValueAtTime(level, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);
        osc.connect(gain);
        gain.connect(this.dest(ctx));
        osc.start(now);
        osc.stop(now + decay + 0.01);
      }
      return;
    }
    const bedKind: BedKind = kind === 'plant' ? 'snow' : kind;
    const src = ctx.createBufferSource();
    src.buffer = this.bed(ctx, bedKind);
    const gain = ctx.createGain();
    const dur = bedKind === 'fire' || bedKind === 'gas' || bedKind === 'lava' ? 0.45 : 0.24;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(bedKind === 'snow' ? 0.14 : 0.3, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(gain);
    gain.connect(this.dest(ctx));
    src.start(now, Math.random() * 2);
    src.stop(now + dur + 0.01);
  }

  /** Glass cracking: a few bright, quickly dying pings plus a noise tick. */
  public playGlassBreak(pan = 0) {
    if (!this.gate('glass', 0.05)) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let k = 0; k < 3; k++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const f = 2400 + Math.random() * 3600;
      const t0 = now + k * 0.018 + Math.random() * 0.01;
      osc.frequency.setValueAtTime(f, t0);
      gain.gain.setValueAtTime(0.03, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
      osc.connect(gain);
      gain.connect(this.pannerFor(ctx, pan));
      osc.start(t0);
      osc.stop(t0 + 0.13);
    }
    this.lastAmbientAt = 0;
    this.nextPan = pan;
    this.burst(7000, 0.5, 0.04, 0.04, 'highpass');
  }

  /** Pump motor: low hum with a little rumble. */
  public playPump() {
    if (!this.gate('pump', 0.18)) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(78 + Math.random() * 10, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.03, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.dest(ctx));
    osc.start(now);
    osc.stop(now + 0.21);
    this.lastAmbientAt = 0;
    this.burst(260, 1.5, 0.12, 0.012, 'lowpass');
  }

  /** Laser pulse: a short falling zap. */
  public playLaser() {
    if (!this.gate('laser', 0.07)) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1500, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.09);
    gain.gain.setValueAtTime(0.018, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    osc.connect(gain);
    gain.connect(this.dest(ctx));
    osc.start(now);
    osc.stop(now + 0.11);
  }

  /** Tesla coil: electric buzz crackle. */
  public playTesla() {
    if (!this.gate('tesla', 0.12)) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(120, now);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 2;
    gain.gain.setValueAtTime(0.03, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(bp);
    bp.connect(gain);
    gain.connect(this.dest(ctx));
    osc.start(now);
    osc.stop(now + 0.15);
    this.lastAmbientAt = 0;
    this.burst(4500, 0.8, 0.05, 0.03, 'highpass');
  }

  /** Sliding door: a dull thunk. */
  public playDoor() {
    if (!this.gate('door', 0.2)) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.12);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.dest(ctx));
    osc.start(now);
    osc.stop(now + 0.15);
  }

  /** Thick molten material: slow glooping blip. */
  public playMolten() {
    if (!this.gate('molten', 0.15)) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const f = 90 + Math.random() * 90;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 1.6, now + 0.1);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    osc.connect(gain);
    gain.connect(this.dest(ctx));
    osc.start(now);
    osc.stop(now + 0.14);
  }

  /** Undo: two quick descending notes. */
  public playUndo() {
    this.playTap(620, 0.05, 0.045);
    setTimeout(() => this.playTap(440, 0.07, 0.045), 55);
  }

  /** Saved: a small rising chime. */
  public playSaved() {
    this.playTap(660, 0.08, 0.05);
    setTimeout(() => this.playTap(880, 0.12, 0.05), 90);
  }

  public playSpark() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastToneAt < 0.06) return;
    this.lastToneAt = now;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.05);

    gain.gain.setValueAtTime(0.025, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    osc.connect(gain);
    gain.connect(this.dest(ctx));
    osc.start(now);
    osc.stop(now + 0.06);
  }
}

export const sandboxAudio = new SandboxAudio();
