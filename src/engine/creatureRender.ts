import { Entity } from '../types/sandbox';

/**
 * Render-only creature animation. Everything here is derived from fields the
 * simulation already owns (velocity, timer, dir), plus a tiny per-entity
 * smoothing cache. It never touches simulation state, so determinism,
 * save files and hashes are unaffected.
 */
interface Smooth {
  sq: number; // squash amount, +: squashed, -: stretched
  prevVy: number;
  look: number;
}
const cache = new Map<number, Smooth>();

function smooth(ent: Entity): Smooth {
  let s = cache.get(ent.id);
  if (!s) {
    s = { sq: 0, prevVy: ent.vy, look: ent.dir };
    cache.set(ent.id, s);
    if (cache.size > 512) cache.delete(cache.keys().next().value as number);
  }
  return s;
}

const INK = '#12201a';

/** Returns true when it drew the creature. ctx is already translated to the entity centre. */
export function drawCreature(ctx: CanvasRenderingContext2D, ent: Entity, er: number): boolean {
  if (ent.kind === 'frog') return drawFrog(ctx, ent, er);
  if (ent.kind === 'fish') return drawFish(ctx, ent, er);
  if (ent.kind === 'spider') return drawSpider(ctx, ent, er);
  if (ent.kind === 'crab') return drawCrab(ctx, ent, er);
  if (ent.kind === 'firefly') return drawFirefly(ctx, ent, er);
  return false;
}

function drawFrog(ctx: CanvasRenderingContext2D, ent: Entity, er: number): boolean {
  const s = smooth(ent);
  // landing: a sharp drop in |vy| compresses the body, then it eases back
  const landed = s.prevVy > 0.8 && ent.vy < s.prevVy * 0.4;
  if (landed) s.sq = Math.min(0.45, s.prevVy * 0.18);
  // airborne: stretch along travel direction
  const air = Math.min(0.35, Math.abs(ent.vy) * 0.12);
  const target = landed ? s.sq : Math.abs(ent.vy) > 0.5 ? -air : 0;
  s.sq += (target - s.sq) * (landed ? 0.5 : 0.18);
  s.prevVy = ent.vy;
  if (Math.abs(ent.vx) > 0.2) s.look += (Math.sign(ent.vx) - s.look) * 0.25;

  const sqx = 1 + s.sq * 0.9;
  const sqy = 1 - s.sq;
  const rising = ent.vy < -0.3;
  const sinking = ent.vy > 0.3;
  ctx.save();
  ctx.translate(0, er * 0.15 * s.sq * 2);
  ctx.scale(sqx, sqy);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1, er * 0.22);
  ctx.strokeStyle = INK;

  // hind legs: folded when idle, extended when leaping
  const ext = rising ? 1 : sinking ? 0.5 : 0;
  ctx.fillStyle = '#3cb83c';
  for (const sd of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sd * er * 0.6, er * 0.1);
    ctx.lineTo(sd * er * (0.95 + ext * 0.5), er * (0.55 + ext * 0.7));
    ctx.lineTo(sd * er * (1.3 + ext * 0.7), er * (0.8 + ext * 0.8));
    ctx.stroke();
  }
  // body
  ctx.fillStyle = '#4cd94c';
  ctx.beginPath();
  ctx.ellipse(0, 0, er * 1.1, er * 0.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // belly highlight
  ctx.fillStyle = 'rgba(220,255,170,0.55)';
  ctx.beginPath();
  ctx.ellipse(0, er * 0.3, er * 0.7, er * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  // eyes look toward travel direction
  const lk = s.look * er * 0.1;
  for (const sd of [-1, 1]) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(sd * er * 0.42, -er * 0.62, er * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(sd * er * 0.42 + lk, -er * 0.62, er * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return true;
}

function drawFish(ctx: CanvasRenderingContext2D, ent: Entity, er: number): boolean {
  const s = smooth(ent);
  const speed = Math.min(1.4, Math.hypot(ent.vx, ent.vy));
  // tail frequency follows speed; phase from the entity timer
  const wag = Math.sin(ent.timer * (0.22 + speed * 0.35) + ent.id) * (0.25 + speed * 0.3);
  const tilt = Math.max(-0.5, Math.min(0.5, (ent.vy / Math.max(0.3, Math.abs(ent.vx) + 0.3)) * 0.4));
  s.look += (ent.dir - s.look) * 0.2;

  ctx.save();
  ctx.scale(s.look >= 0 ? 1 : -1, 1);
  ctx.rotate(tilt * Math.sign(s.look || 1) * (s.look >= 0 ? 1 : -1));
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1, er * 0.2);
  ctx.strokeStyle = '#5c2608';

  // tail as a rotating fin, hinged at the rear of the body
  ctx.save();
  ctx.translate(-er * 0.95, 0);
  ctx.rotate(wag);
  ctx.fillStyle = '#ff7a2e';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-er * 0.9, -er * 0.6);
  ctx.quadraticCurveTo(-er * 0.65, 0, -er * 0.9, er * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#ff9242';
  ctx.beginPath();
  ctx.ellipse(0, 0, er * 1.15, er * 0.65, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // belly + dorsal fin + eye
  ctx.fillStyle = 'rgba(255,240,200,0.6)';
  ctx.beginPath();
  ctx.ellipse(er * 0.05, er * 0.28, er * 0.85, er * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e8651c';
  ctx.beginPath();
  ctx.moveTo(-er * 0.3, -er * 0.55);
  ctx.lineTo(er * 0.1, -er * (0.95 + wag * 0.2));
  ctx.lineTo(er * 0.45, -er * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(er * 0.65, -er * 0.12, er * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111';
  ctx.beginPath();
  ctx.arc(er * 0.69, -er * 0.12, er * 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return true;
}

function drawSpider(ctx: CanvasRenderingContext2D, ent: Entity, er: number): boolean {
  const speed = Math.hypot(ent.vx, ent.vy);
  const t = ent.timer * (0.25 + speed * 0.6);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#151824';
  ctx.lineWidth = Math.max(1, er * 0.2);
  // 4 legs per side as two-segment limbs, alternating tetrapod gait
  for (const sd of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const ph = t + (i % 2 === 0 ? 0 : Math.PI) + (sd > 0 ? Math.PI * 0.5 : 0);
      const lift = Math.sin(ph) * Math.min(1, speed * 3 + 0.15) * er * 0.25;
      const baseY = (i - 1.5) * er * 0.28;
      const kx = sd * er * 0.95;
      const ky = baseY * 1.7 - er * 0.55 + lift * 0.5;
      ctx.beginPath();
      ctx.moveTo(sd * er * 0.35, baseY * 0.5);
      ctx.lineTo(kx, ky);
      ctx.lineTo(sd * er * 1.45, baseY * 2.1 + er * 0.35 - Math.max(0, lift));
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#2d3247';
  ctx.beginPath();
  ctx.ellipse(-er * 0.2, 0, er * 0.7, er * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(er * 0.5, -er * 0.05, er * 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ff4a4a';
  for (const dy of [-0.15, 0.12]) {
    ctx.beginPath();
    ctx.arc(er * 0.68, -er * 0.05 + dy * er, er * 0.07, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return true;
}

function drawCrab(ctx: CanvasRenderingContext2D, ent: Entity, er: number): boolean {
  const speed = Math.min(1, Math.hypot(ent.vx, ent.vy));
  const t = ent.timer * (0.15 + speed * 0.6) + ent.id;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#6e2408';
  ctx.lineWidth = Math.max(1, er * 0.2);
  // three walking legs a side, stepping in turn
  for (const sd of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const lift = Math.max(0, Math.sin(t + i * 2.1 + (sd > 0 ? Math.PI : 0))) * er * 0.28 * Math.min(1, speed * 4);
      ctx.beginPath();
      ctx.moveTo(sd * er * 0.55, er * 0.15);
      ctx.lineTo(sd * er * (1.0 + i * 0.22), er * (0.15 + i * 0.1) - lift);
      ctx.lineTo(sd * er * (1.12 + i * 0.28), er * 0.8 - lift);
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#ff7b1c';
  // pincers that open and shut
  const gape = 0.25 + (Math.sin(ent.timer * 0.08 + ent.id) + 1) * 0.2;
  for (const sd of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sd * er * 0.6, -er * 0.15);
    ctx.lineTo(sd * er * 1.05, -er * 0.6);
    ctx.stroke();
    ctx.beginPath();
    const a = sd > 0 ? -Math.PI / 3 : (-Math.PI * 2) / 3;
    ctx.moveTo(sd * er * 1.15, -er * 0.85);
    ctx.arc(sd * er * 1.15, -er * 0.85, er * 0.45, a + gape, a - gape + Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.ellipse(0, 0, er * 0.9, er * 0.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,210,150,0.55)';
  ctx.beginPath();
  ctx.ellipse(0, -er * 0.18, er * 0.55, er * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  // eyes on stalks
  for (const sd of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sd * er * 0.25, -er * 0.45);
    ctx.lineTo(sd * er * 0.32, -er * 0.88);
    ctx.stroke();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(sd * er * 0.32, -er * 0.92, er * 0.15, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return true;
}

function drawFirefly(ctx: CanvasRenderingContext2D, ent: Entity, er: number): boolean {
  const s = smooth(ent);
  if (Math.abs(ent.vx) > 0.15) s.look += (Math.sign(ent.vx) - s.look) * 0.2;
  const pulse = (Math.sin(ent.glow) + 1) * 0.5;
  const flap = Math.sin(ent.timer * 1.3 + ent.id);
  ctx.save();
  ctx.scale(s.look >= 0 ? 1 : -1, 1);
  // the lamp at its tail
  const halo = ctx.createRadialGradient(-er * 0.5, er * 0.2, 0, -er * 0.5, er * 0.2, er * (2 + pulse * 1.4));
  halo.addColorStop(0, `rgba(255, 250, 130, ${0.55 + pulse * 0.4})`);
  halo.addColorStop(1, 'rgba(255, 250, 130, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(-er * 0.5, er * 0.2, er * (2 + pulse * 1.4), 0, Math.PI * 2);
  ctx.fill();
  // wings
  ctx.fillStyle = 'rgba(215,235,255,0.6)';
  for (const k of [0.15, -0.35]) {
    ctx.beginPath();
    ctx.ellipse(k * er, -er * (0.55 + flap * 0.25), er * 0.3, er * (0.6 + flap * 0.15), k * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = `rgb(255, ${225 + Math.round(pulse * 30)}, ${70 + Math.round(pulse * 90)})`;
  ctx.beginPath();
  ctx.ellipse(-er * 0.45, er * 0.18, er * 0.5, er * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a2a16';
  ctx.beginPath();
  ctx.ellipse(er * 0.15, 0, er * 0.42, er * 0.32, 0, 0, Math.PI * 2);
  ctx.arc(er * 0.6, -er * 0.08, er * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return true;
}
