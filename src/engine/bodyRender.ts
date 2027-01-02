import { perilOf } from './humanSurvival';
import { stageOf } from './humanCivic';
import { drawTool, type ToolShape } from './toolRender';
import type { Tool } from './humanTools';
import { Entity , type BodyState } from '../types/sandbox';
import {
  H_HEAD,
  H_L_ELBOW,
  H_L_FOOT,
  H_L_HAND,
  H_L_HIP,
  H_L_KNEE,
  H_NECK,
  H_PELVIS,
  H_R_ELBOW,
  H_R_FOOT,
  H_R_HAND,
  H_R_HIP,
  H_R_KNEE,
} from './bodies';

const LUMP: Record<string, string> = { stone: '#a3a0a8', clay: '#b9774f', coal: '#2f2f36', copper: '#c9773d', iron: '#8d99ae', earth: '#76502c' };

/** A load in the arms: logs, a sheaf, a basket of food, or lumps of rock and ore. */
function drawLoad(ctx: CanvasRenderingContext2D, kind: string, many: number, x: number, y: number, s: number, ink: number): void {
  if (kind === 'wood') {
    for (let k = 0; k < many; k++) {
      const top = y - k * s * 0.85;
      limb(ctx, [{ x: x - s * 1.7, y: top }, { x: x + s * 1.7, y: top }], s * 0.75, '#8b5a2b', ink);
      dot(ctx, x + s * 1.7, top, s * 0.4, '#d9ab6b', ink * 0.4);
    }
  } else if (kind === 'grain') {
    for (let k = -many; k <= many; k++) {
      limb(ctx, [{ x, y: y + s }, { x: x + k * s * 0.45, y: y - s * 1.6 }], s * 0.22, '#e3b84a', ink * 0.4);
      dot(ctx, x + k * s * 0.45, y - s * 1.7, s * 0.3, '#f4d35e', ink * 0.3);
    }
    limb(ctx, [{ x: x - s * 0.6, y }, { x: x + s * 0.6, y }], s * 0.3, '#8b5a2b', ink * 0.4);
  } else if (kind === 'food') {
    for (let k = 0; k <= many; k++) dot(ctx, x - s * 0.8 + k * s * 0.55, y - s * 0.4, s * 0.45, k % 2 ? '#d9544d' : '#7fae4c', ink * 0.5);
    ctx.fillStyle = '#a5793f';
    ctx.fillRect(x - s * 1.3, y - s * 0.2, s * 2.6, s * 1.2);
  } else {
    for (let k = 0; k < many; k++) dot(ctx, x + [0, -0.8, 0.8][k] * s, y - [0, -0.5, -0.5][k] * s - (k ? 0 : s * 0.4), s * 0.85, LUMP[kind] ?? '#a3a0a8', ink);
  }
}

/** A shape filled and edged, from x,y pairs. */
function shape(ctx: CanvasRenderingContext2D, color: string, ink: number, ...p: number[]): void {
  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = '#2a1a10';
  ctx.lineWidth = ink;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/**
 * A handbarrow pushed ahead: a planked tray with flared sides and iron corners, two shafts back to
 * the hands, a resting leg and a spoked wheel that turns as it rolls. The load is heaped above it.
 */
export function drawCart(ctx: CanvasRenderingContext2D, lumps: string[], hand: { x: number; y: number }, ground: number, dir: number, s: number, ink: number): void {
  const at = (d: number) => hand.x + dir * s * d;
  const floor = ground + s * 0.3;
  const up = (h: number) => floor - s * h;
  const thin = ink * 0.6;

  // the far shaft, in shadow, and the leg it rests on
  shape(ctx, '#5a3a20', thin, hand.x, hand.y - s * 0.55, at(2), up(2.9), at(2), up(2.5), hand.x, hand.y - s * 0.2);
  shape(ctx, '#6b4526', thin, at(2.1), up(2), at(2.7), up(2), at(2.3), up(0.5), at(1.7), up(0.5));

  // the load first, so the near boards stand in front of its foot
  const heap = lumps.slice(0, lumps[0] === 'wood' ? 6 : 9);
  heap.forEach((kind, k) => {
    const row = k < 5 ? 0 : k < 8 ? 1 : 2;
    const x = at(row === 0 ? 2.5 + k * 1.05 : row === 1 ? 3 + (k - 5) * 1.15 : 4.1);
    const y = up(4 + row * 0.8);
    if (kind === 'wood') {
      // logs lie two to a row, staggered
      const x = at(3.2 + (k % 2) * 2.3 + (k > 1 ? 0.3 : 0));
      const y = up(3.9 + Math.floor(k / 2) * 0.8);
      shape(ctx, '#8b5a2b', thin, x - s * 0.9, y - s * 0.4, x + s * 0.9, y - s * 0.4, x + s * 0.9, y + s * 0.4, x - s * 0.9, y + s * 0.4);
      dot(ctx, x + dir * s * 0.9, y, s * 0.4, '#d9ab6b', thin);
      return;
    }
    // a knobbly lump, each a little different, with the light on top
    const r = s * (0.72 + (k % 3) * 0.09);
    const pts: number[] = [];
    for (let j = 0; j < 7; j++) {
      const t = (j / 7) * Math.PI * 2 + k;
      const rr = r * (j % 2 ? 0.82 : 1.05);
      pts.push(x + Math.cos(t) * rr, y + Math.sin(t) * rr);
    }
    shape(ctx, LUMP[kind] ?? '#a3a0a8', thin, ...pts);
    dot(ctx, x - r * 0.25, y - r * 0.3, r * 0.25, 'rgba(255,255,255,0.45)', 0);
  });

  // the tray: boards with a lighter rim and iron at the corners
  shape(ctx, '#a9743c', ink, at(1.6), up(3.4), at(7.6), up(3.4), at(6.6), up(1.8), at(2.3), up(1.8));
  shape(ctx, '#c8955a', thin, at(1.4), up(3.75), at(7.8), up(3.75), at(7.6), up(3.3), at(1.6), up(3.3));
  ctx.strokeStyle = 'rgba(60,34,14,0.7)';
  ctx.lineWidth = Math.max(0.5, s * 0.12);
  ctx.beginPath();
  for (const d of [3.2, 4.6, 6]) {
    ctx.moveTo(at(d), up(3.3));
    ctx.lineTo(at(d - 0.05), up(1.85));
  }
  ctx.stroke();
  for (const [top, foot] of [[1.75, 2.4], [7.45, 6.5]]) shape(ctx, '#565a63', thin, at(top - 0.2), up(3.35), at(top + 0.2), up(3.35), at(foot + 0.2), up(1.8), at(foot - 0.2), up(1.8));

  // the near shaft runs from the fist under the tray to the axle
  shape(ctx, '#8b5a2b', thin, hand.x, hand.y - s * 0.2, at(5.9), up(1.55), at(5.9), up(1.05), hand.x, hand.y + s * 0.3);
  dot(ctx, hand.x, hand.y + s * 0.05, s * 0.3, '#4a2c1c', thin);

  // the wheel: iron tyre, wooden felloe, six spokes that turn with the ground covered
  const cx = at(5.9);
  const cy = up(1.35);
  const r = s * 1.45;
  dot(ctx, cx, cy, r, '#3d4048', ink);
  dot(ctx, cx, cy, r * 0.8, '#b98a52', 0);
  dot(ctx, cx, cy, r * 0.6, '#3a2616', 0);
  const turn = hand.x / r;
  ctx.strokeStyle = '#c8955a';
  ctx.lineWidth = Math.max(0.6, s * 0.22);
  ctx.beginPath();
  for (let k = 0; k < 3; k++) {
    const t = turn + (k * Math.PI) / 3;
    ctx.moveTo(cx - Math.cos(t) * r * 0.68, cy - Math.sin(t) * r * 0.68);
    ctx.lineTo(cx + Math.cos(t) * r * 0.68, cy + Math.sin(t) * r * 0.68);
  }
  ctx.stroke();
  dot(ctx, cx, cy, r * 0.22, '#565a63', thin);
}

/** What each trade wears. */
const OUTFITS = {
  healer: { shirt: '#f4f6f8', pants: '#8fa3b8', hat: '#ffffff' },
  builder: { shirt: '#e8852b', pants: '#4b5563', hat: '#f2c230' },
  farmer: { shirt: '#9a6b3f', pants: '#3f6212', hat: '#d8b56a' },
  firefighter: { shirt: '#b3261e', pants: '#2b2b33', hat: '#d8402f' },
  gatherer: { shirt: '#4d7c3a', pants: '#6b4a2e', hat: '#4d9a57' },
  miner: { shirt: '#2f4a7a', pants: '#27324d', hat: '#e5e7eb' },
  lumber: { shirt: '#a8322a', pants: '#3a4a5c', hat: '#7a4a25' },
  mason: { shirt: '#8c8f96', pants: '#55504a', hat: '#e9e2d0' },
} as const;
const roleOf = (b: BodyState): keyof typeof OUTFITS | undefined =>
  b.size !== undefined ? undefined : b.healer ? 'healer' : b.job === 'gatherer' && b.speciality ? b.speciality : b.job;
const SHIRTS = ['#ef5b5b', '#4aa3ff', '#58c47a', '#f2b63d', '#a07cf0'];
const PANTS = ['#2e3a59', '#3b3b4f', '#4a3a2a', '#26433a', '#3a2c4d'];
const SKIN = ['#ffd9b3', '#f1c08f', '#c68a5b', '#8d5a3a', '#ffe0c8'];
const INK = '#171326';

function limb(
  ctx: CanvasRenderingContext2D,
  pts: Array<{ x: number; y: number }>,
  w: number,
  color: string,
  ink: number
): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.strokeStyle = INK;
  ctx.lineWidth = w + ink * 2;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, ink: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r + ink, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Draws a Verlet body in screen space. */
/** What the weather and the village's skills put on people's backs. */
let wardrobe = { winter: false, rain: false, woven: false };
export function setWardrobe(next: typeof wardrobe): void {
  wardrobe = next;
}
const COATS = ['#6d4c41', '#455a64', '#5d4a78', '#4e6b52'];

/** Animation clock in simulation milliseconds, so limbs speed up and freeze with the world. */
let animMs = 0;
/** The last icon shown over each person, and until when it lingers (in ticks). */
const lastIcon = new WeakMap<object, { icon: string; until: number }>();
export function setAnimTime(tick: number): void {
  animMs = (tick * 1000) / 60;
}

export function drawBody(ctx: CanvasRenderingContext2D, ent: Entity, sx: number, sy: number): void {
  const b = ent.body;
  if (!b) return;
  // children are drawn smaller, feet on the same ground
  const k = (b.size ?? 1) * (b.kind === 'human' ? 1.2 : 1);
  const s = Math.min(sx, sy) * k;
  const foot = k !== 1 ? { x: (b.pts[8].x + b.pts[10].x) / 2, y: Math.max(b.pts[8].y, b.pts[10].y) } : null;
  const P = b.pts.map((p) =>
    foot ? { x: (foot.x + (p.x - foot.x) * k) * sx, y: (foot.y + (p.y - foot.y) * k) * sy } : { x: p.x * sx, y: p.y * sy }
  );
  const ink = Math.max(0.8, s * 0.28);

  ctx.save();
  if (b.kind === 'crate') {
    const c = [P[0], P[2], P[8], P[6]];
    ctx.beginPath();
    ctx.moveTo(c[0].x, c[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(c[i].x, c[i].y);
    ctx.closePath();
    ctx.fillStyle = '#c98f4f';
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = ink * 2;
    ctx.stroke();
    // planks + brace
    ctx.strokeStyle = '#8f5d2c';
    ctx.lineWidth = Math.max(0.8, s * 0.35);
    ctx.beginPath();
    ctx.moveTo(P[3].x, P[3].y);
    ctx.lineTo(P[5].x, P[5].y);
    ctx.moveTo(P[1].x, P[1].y);
    ctx.lineTo(P[7].x, P[7].y);
    ctx.moveTo(P[0].x, P[0].y);
    ctx.lineTo(P[8].x, P[8].y);
    ctx.stroke();
    // light edge on the top side
    ctx.strokeStyle = 'rgba(255,236,190,0.7)';
    ctx.lineWidth = Math.max(0.6, s * 0.25);
    ctx.beginPath();
    ctx.moveTo(c[0].x, c[0].y);
    ctx.lineTo(c[1].x, c[1].y);
    ctx.stroke();
    ctx.fillStyle = '#4a3016';
    for (const q of c) {
      ctx.beginPath();
      ctx.arc(q.x, q.y, Math.max(0.5, s * 0.2), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // indoors: only a face at the lit window
  if (b.indoors && b.alive && b.home !== undefined && b.homeY !== undefined) {
    const wide = sx * 1.6;
    const wx = (b.home + 10.5 + (ent.id % 3)) * sx;
    const wy = (b.homeY - 7) * sy + (k < 1.2 ? sy * 1.2 : 0);
    ctx.fillStyle = 'rgba(255,214,120,0.35)';
    ctx.fillRect((b.home + 10) * sx, (b.homeY - 9) * sy, 4 * sx, 4 * sy);
    dot(ctx, wx, wy, wide * k * 0.6, SKIN[(ent.id * 3) % SKIN.length], ink * 0.6);
    if (b.act === 'sleep') {
      ctx.font = `${Math.max(9, s * 3)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('💤', (b.home + 8.5 + (ent.id % 3) * 3) * sx, (b.homeY - 21) * sy);
    }
    ctx.restore();
    return;
  }

  const role = roleOf(b);
  // in the cold everyone wraps up, once there is cloth to do it with
  const wrapped = wardrobe.woven && wardrobe.winter && !!b.alive;
  const shirt: string = role ? OUTFITS[role].shirt : wrapped ? COATS[ent.id % COATS.length] : SHIRTS[ent.id % SHIRTS.length];
  const pants: string = role ? OUTFITS[role].pants : PANTS[ent.id % PANTS.length];
  const skin = SKIN[(ent.id * 3) % SKIN.length];
  const dead = !b.alive;
  const dir = ent.dir >= 0 ? 1 : -1;
  if (dead) ctx.globalAlpha = 0.9;

  const lw = s * 1.3;
  const woman = ent.id % 2 === 0;
  // a short sleeve to the elbow, then bare forearm
  const sleeved = (arm: Array<{ x: number; y: number }>) => {
    limb(ctx, [arm[1], arm[2]], lw * 0.68, wrapped ? shirt : skin, ink);
    limb(ctx, [arm[0], arm[1]], lw * 0.9, shirt, ink);
  };
  // back limbs first (the side away from the walking direction reads as "far")
  const farLeft = dir > 0;
  const legs = farLeft
    ? [
        [P[H_L_HIP], P[H_L_KNEE], P[H_L_FOOT]],
        [P[H_R_HIP], P[H_R_KNEE], P[H_R_FOOT]],
      ]
    : [
        [P[H_R_HIP], P[H_R_KNEE], P[H_R_FOOT]],
        [P[H_L_HIP], P[H_L_KNEE], P[H_L_FOOT]],
      ];
  const arms = farLeft
    ? [
        [P[H_NECK], P[H_L_ELBOW], P[H_L_HAND]],
        [P[H_NECK], P[H_R_ELBOW], P[H_R_HAND]],
      ]
    : [
        [P[H_NECK], P[H_R_ELBOW], P[H_R_HAND]],
        [P[H_NECK], P[H_L_ELBOW], P[H_L_HAND]],
      ];

  // far arm + far leg
  sleeved(arms[0]);
  dot(ctx, arms[0][2].x, arms[0][2].y, s * 0.55, skin, ink * 0.8);
  limb(ctx, legs[0], lw * 0.95, woman && !role ? skin : pants, ink);
  dot(ctx, legs[0][2].x, legs[0][2].y, s * 0.85, '#4a2e1d', ink * 0.8);

  // torso (hips -> neck) with a darker belt line
  const mid = P[H_PELVIS];
  const neckPt = P[H_NECK];
  // shoulders wider than the waist
  limb(ctx, [mid, neckPt], lw * 1.55, shirt, ink);
  limb(ctx, [{ x: (mid.x + neckPt.x) / 2, y: (mid.y + neckPt.y) / 2 }, neckPt], lw * 1.95, shirt, ink);
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = Math.max(0.8, s * 0.35);
  ctx.beginPath();
  ctx.moveTo(P[H_L_HIP].x, P[H_L_HIP].y);
  ctx.lineTo(P[H_R_HIP].x, P[H_R_HIP].y);
  ctx.stroke();
  if (!woman) dot(ctx, (P[H_L_HIP].x + P[H_R_HIP].x) / 2, (P[H_L_HIP].y + P[H_R_HIP].y) / 2, s * 0.32, '#e9c14a', ink * 0.5);

  // near leg + arm
  limb(ctx, legs[1], lw * 0.95, woman && !role ? skin : pants, ink);
  dot(ctx, legs[1][2].x, legs[1][2].y, s * 0.85, '#4a2e1d', ink * 0.8);
  if ((woman && !role) || role === 'healer') {
    // a dress or a physician's coat down to the knees
    const k1 = legs[0][1];
    const k2 = legs[1][1];
    const ax = mid.x - neckPt.x;
    const ay = mid.y - neckPt.y;
    const al = Math.hypot(ax, ay) || 1;
    const px = -ay / al;
    const py = ax / al;
    const hemX = mid.x + (ax / al) * s * 2.3;
    const hemY = mid.y + (ay / al) * s * 2.3;
    const spread = Math.max(s * 1.5, Math.abs((k1.x - k2.x) * px + (k1.y - k2.y) * py) / 2 + s);
    ctx.fillStyle = shirt;
    ctx.strokeStyle = INK;
    ctx.lineWidth = ink;
    ctx.beginPath();
    ctx.moveTo(mid.x - (ax / al) * s + px * s * 0.8, mid.y - (ay / al) * s + py * s * 0.8);
    ctx.lineTo(hemX + px * spread, hemY + py * spread);
    ctx.lineTo(hemX - px * spread, hemY - py * spread);
    ctx.lineTo(mid.x - (ax / al) * s - px * s * 0.8, mid.y - (ay / al) * s - py * s * 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  // the marks of the trade, on the chest or back
  if (role && !dead) {
    const cx = mid.x + (neckPt.x - mid.x) * 0.6;
    const cy = mid.y + (neckPt.y - mid.y) * 0.6;
    if (role === 'healer') {
      ctx.fillStyle = '#d32f2f';
      ctx.fillRect(cx - s * 0.25, cy - s * 0.75, s * 0.5, s * 1.5);
      ctx.fillRect(cx - s * 0.75, cy - s * 0.25, s * 1.5, s * 0.5);
    } else if (role === 'builder' || role === 'firefighter') {
      ctx.fillStyle = role === 'builder' ? '#f7f3a1' : '#ffd23f';
      ctx.fillRect(cx - s * 1.15, cy, s * 2.3, s * 0.4);
    } else if (role === 'farmer') {
      // the straps of a work apron
      ctx.fillStyle = '#e7d3a1';
      ctx.fillRect(cx - s * 0.7, cy - s * 0.6, s * 0.3, s * 2);
      ctx.fillRect(cx + s * 0.4, cy - s * 0.6, s * 0.3, s * 2);
    } else if (role === 'lumber') {
      // a checked shirt
      ctx.fillStyle = '#2b1a16';
      ctx.fillRect(cx - s * 1.1, cy - s * 0.1, s * 2.2, s * 0.25);
      ctx.fillRect(cx - s * 0.15, cy - s * 0.8, s * 0.3, s * 1.9);
    } else if (role === 'mason') {
      // a leather apron
      ctx.fillStyle = '#8a5a33';
      ctx.fillRect(cx - s * 0.8, cy - s * 0.1, s * 1.6, s * 2.1);
    } else if (role === 'gatherer') {
      dot(ctx, cx - dir * s * 1.5, cy, s * 0.95, '#a5793f', ink * 0.7);
    } else dot(ctx, cx, cy + s * 0.4, s * 0.35, '#d9a93a', ink * 0.5);
  }
  sleeved(arms[1]);
  dot(ctx, arms[1][2].x, arms[1][2].y, s * 0.55, skin, ink * 0.8);

  // head
  const hd = P[H_HEAD];
  const nk = P[H_NECK];
  limb(ctx, [nk, hd], lw * 0.6, skin, ink * 0.6);
  if (woman) {
    // long hair falls behind the head
    const back = Math.atan2(hd.y - nk.y, hd.x - nk.x) - (Math.PI / 2) * dir;
    const bx = hd.x + Math.cos(back) * s * 0.8;
    const by = hd.y + Math.sin(back) * s * 0.8;
    limb(ctx, [{ x: bx, y: by }, { x: bx + (nk.x - hd.x) * 1.1, y: by + (nk.y - hd.y) * 1.1 }], s * 1.3, stageOf(b) === 'Elder' ? '#d9d9e0' : ent.id % 4 === 0 ? '#3b2a1e' : '#8a4b22', ink * 0.5);
  }
  dot(ctx, hd.x, hd.y, s * 1.35, skin, ink);
  // hair cap oriented away from the neck
  const ang = Math.atan2(hd.y - nk.y, hd.x - nk.x);
  ctx.beginPath();
  ctx.arc(hd.x, hd.y, s * 1.35, ang - 1.35, ang + 1.35);
  ctx.lineTo(hd.x, hd.y);
  ctx.closePath();
  ctx.fillStyle = stageOf(b) === 'Elder' ? '#d9d9e0' : woman ? (ent.id % 4 === 0 ? '#3b2a1e' : '#8a4b22') : ent.id % 4 === 1 ? '#2a1d16' : '#c9932f';
  ctx.fill();
  // face: eye on the facing side, X eyes when dead
  const fx = Math.cos(ang + Math.PI / 2) * dir;
  const fy = Math.sin(ang + Math.PI / 2) * dir;
  const ex = hd.x + fx * s * 0.55 - Math.cos(ang) * s * 0.1;
  const ey = hd.y + fy * s * 0.55 - Math.sin(ang) * s * 0.1;
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  if (dead) {
    ctx.lineWidth = Math.max(0.6, s * 0.2);
    const r = s * 0.28;
    ctx.beginPath();
    ctx.moveTo(ex - r, ey - r);
    ctx.lineTo(ex + r, ey + r);
    ctx.moveTo(ex + r, ey - r);
    ctx.lineTo(ex - r, ey + r);
    ctx.stroke();
  } else {
    // an eye with a white and a pupil, shut now and then or in sleep
    const shut = b.act === 'sleep' || (animMs + ent.id * 977) % 3400 < 130;
    const down = { x: -Math.cos(ang), y: -Math.sin(ang) };
    if (shut) {
      ctx.lineWidth = Math.max(0.6, s * 0.18);
      ctx.beginPath();
      ctx.moveTo(ex - fx * s * 0.3, ey - fy * s * 0.3);
      ctx.lineTo(ex + fx * s * 0.3, ey + fy * s * 0.3);
      ctx.stroke();
    } else {
      dot(ctx, ex, ey, s * 0.36, '#ffffff', ink * 0.35);
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(ex + fx * s * 0.1, ey + fy * s * 0.1, Math.max(0.5, s * 0.2), 0, Math.PI * 2);
      ctx.fill();
    }
    // a rosy cheek
    ctx.fillStyle = 'rgba(232,96,96,0.45)';
    ctx.beginPath();
    ctx.arc(ex - fx * s * 0.15 + down.x * s * 0.45, ey - fy * s * 0.15 + down.y * s * 0.45, s * 0.26, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!dead) {
    const mx = ex + fx * s * 0.1 - Math.cos(ang) * s * 0.75;
    const my = ey + fy * s * 0.1 - Math.sin(ang) * s * 0.75;
    if (b.panic || b.onFire || b.stun || (b.air ?? 600) < 240) {
      // frightened or hurting: mouth open
      dot(ctx, mx, my, s * 0.3, INK, 0);
    } else {
      // smiling when life is good, turned down when it is not
      const bend = ((b.mood ?? 75) - 50) / 50;
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(0.6, s * 0.18);
      ctx.beginPath();
      ctx.moveTo(mx - fx * s * 0.4, my - fy * s * 0.4);
      ctx.quadraticCurveTo(mx - Math.cos(ang) * s * 0.45 * bend, my - Math.sin(ang) * s * 0.45 * bend, mx + fx * s * 0.4, my + fy * s * 0.4);
      ctx.stroke();
    }
  }
  // a hat for their trade
  if (!dead && b.chief && b.size === undefined) {
    // the chief's crown
    ctx.fillStyle = '#ffd447';
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(0.5, s * 0.18);
    ctx.beginPath();
    const top = hd.y - s * 1.05;
    ctx.moveTo(hd.x - s * 1.15, top);
    for (const [dx, dy] of [[-1.35, -1.5], [-0.55, -0.7], [0, -1.8], [0.55, -0.7], [1.35, -1.5], [1.15, 0]]) ctx.lineTo(hd.x + s * dx, top + s * dy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (!dead && role) {
    const colour = OUTFITS[role].hat;
    ctx.fillStyle = colour;
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(0.5, s * 0.15);
    ctx.beginPath();
    ctx.ellipse(hd.x, hd.y - s * 1.05, s * (role === 'farmer' ? 1.9 : 1.35), s * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(hd.x, hd.y - s * 1.1, s * 0.85, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    if (role === 'miner') dot(ctx, hd.x + dir * s * 0.7, hd.y - s * 1.45, s * 0.45, '#fff2a8', ink * 0.5);
    else if (role === 'healer') {
      ctx.fillStyle = '#d32f2f';
      ctx.fillRect(hd.x - s * 0.15, hd.y - s * 1.85, s * 0.3, s * 0.8);
      ctx.fillRect(hd.x - s * 0.4, hd.y - s * 1.6, s * 0.8, s * 0.3);
    }
  }
  // whatever is being carried is held out in front, as much of it as there is
  if (!dead && !b.panic && !b.bucket && b.act !== 'sleep' && b.act !== 'work') {
    const cargo = Object.entries(b.cargo ?? {});
    const load = cargo.length ? { kind: cargo[0][0], n: cargo.reduce((n, c) => n + c[1]!, 0) }
      : b.haul ? { kind: b.haul.kind as string, n: b.haul.n }
      : b.goal === 'mend' ? { kind: b.mending === 'clear' ? 'wood' : 'earth', n: 8 }
      : (b.sheaf ?? 0) > 0 ? { kind: 'grain', n: b.sheaf! }
      : (b.wood ?? 0) > 0 ? { kind: 'wood', n: b.wood! }
      : (b.stone ?? 0) > 0 ? { kind: 'stone', n: b.stone! }
      : (b.food ?? 0) > 0 ? { kind: 'food', n: b.food! }
      : undefined;
    if (load && b.cart && (b.haul || b.cargo)) {
      drawCart(ctx, cargo.length ? cargo.flatMap(([kind, n]) => Array<string>(Math.ceil(n! / 3)).fill(kind)) : Array<string>(Math.min(6, Math.ceil(load.n / 2))).fill(load.kind), P[H_R_HAND], Math.max(...P.map((p) => p.y)), dir, s, ink);
    } else if (load) {
      const cx = (P[H_L_HAND].x + P[H_R_HAND].x) / 2 + dir * s * 1.3;
      const cy = (P[H_L_HAND].y + P[H_R_HAND].y) / 2 - s * 0.5;
      drawLoad(ctx, load.kind, Math.min(3, Math.ceil(load.n / 4)), cx, cy, s, ink);
      // the hands close round it
      dot(ctx, cx - dir * s * 1.1, cy + s * 0.5, s * 0.55, skin, ink * 0.8);
    }
  }
  // a pail for fighting fire: empty on the way to fill it, then water or earth inside
  const loaded = (b.bucket ?? 0) > 0 || !!b.pail;
  const pail = !dead && !b.panic && b.size === undefined && (!!b.pail || (b.alarmFire === true && (loaded || b.goal === 'drink' || b.goal === 'dig')));
  if (pail) {
    const hand = P[H_R_HAND];
    const top = hand.y + s * 0.9;
    const low = top + s * 2.4;
    ctx.strokeStyle = '#20222c';
    ctx.lineWidth = Math.max(0.8, s * 0.3);
    ctx.beginPath();
    ctx.arc(hand.x, top, s * 1.2, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#a7adb8';
    ctx.beginPath();
    ctx.moveTo(hand.x - s * 1.4, top);
    ctx.lineTo(hand.x + s * 1.4, top);
    ctx.lineTo(hand.x + s, low);
    ctx.lineTo(hand.x - s, low);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (loaded) {
      ctx.fillStyle = b.earth ? '#7a5536' : '#38bdf8';
      ctx.fillRect(hand.x - s * 1.3, top - s * 0.5, s * 2.6, s * 0.9);
      // what is being thrown arcs toward the flames
      if (b.goal === 'douse' && b.act === 'work') {
        const phase = (animMs / 260) % 1;
        for (let k = 0; k < 7; k++) {
          const q = (phase + k / 7) % 1;
          dot(ctx, hand.x + dir * s * 9 * q, top - s * 5 * q * (1 - q), s * 0.45, ctx.fillStyle as string, 0);
        }
      }
    }
  }
  // the tool in their hand while at work
  if (!dead && !b.panic && !pail && b.size === undefined) {
    const job = b.goal ?? '';
    // which tool's workmanship it is, and what it looks like in use
    const [made, shape]: [Tool | undefined, ToolShape] =
      job === 'dig' || job === 'grade' ? ['shovel', 'shovel']
      : job === 'farm' || job === 'plant' || job === 'forest' || job === 'clear' || job === 'sow' ? ['hoe', 'hoe']
      : job === 'reap' || job === 'harvest' ? ['hoe', 'sickle']
      : job === 'mine' || job === 'tunnel' || job === 'bore' ? ['pick', 'pick']
      : job === 'post' ? (b.speciality === 'miner' || b.speciality === 'mason' ? ['pick', 'pick'] : b.speciality === 'lumber' ? ['axe', 'axe'] : b.job === 'farmer' ? ['hoe', 'hoe'] : b.job === 'builder' ? ['axe', 'hammer'] : [undefined, 'axe'])
      : job === 'wood' ? (b.quarry ? ['pick', 'pick'] : ['axe', 'axe'])
      : job === 'build' || job === 'repair' || job === 'renovate' || job === 'raise' || job === 'rig' || job === 'lay' || job === 'invent' || job === 'project' || job === 'mill' || job === 'bridge' ? ['axe', 'hammer']
      : job === 'craft' && b.making ? [b.making, b.making]
      : [undefined, 'axe'];
    // a seam can be worked with a borrowed wooden pick
      const level = made ? (b[made] ?? (job === 'mine' || job === 'tunnel' || job === 'bore' || job === 'grade' || job === 'post' ? 1 : 0)) : 0;
    if (level > 0) {
      const hand = P[H_R_HAND];
      // swung while they work, carried over the shoulder on the way there
      const tilt = b.act === 'work' ? 0.75 + Math.sin(animMs / 110) * 0.6 : -0.6;
      // once the village works metal, heads are copper and then iron
      drawTool(ctx, shape, (b.metal ? b.metal + 2 : level) as 1 | 2 | 3 | 4, hand.x, hand.y, s, dir, tilt);
    }
  }
  // a rod held out over the water, the line hanging from its tip
  if (!dead && !b.panic && b.goal === 'fish' && b.act === 'work') {
    const hand = P[H_R_HAND];
    const tipX = hand.x + dir * s * 7;
    const tipY = hand.y - s * 4;
    ctx.lineWidth = s * 0.45;
    ctx.strokeStyle = '#8a5a30';
    ctx.beginPath();
    ctx.moveTo(hand.x, hand.y);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    ctx.lineWidth = s * 0.15;
    ctx.strokeStyle = '#e8e8f0';
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX + dir * s, hand.y + s * 7 + Math.sin(animMs / 250) * s * 0.6);
    ctx.stroke();
  }
  // flames licking a burning person
  if (b.onFire && !dead) {
    const t = animMs / 90;
    [hd, mid, P[H_NECK], P[H_L_HAND], P[H_R_HAND]].forEach((q, k) => {
      const flick = 1 + Math.sin(t + k * 2.1) * 0.35;
      ctx.fillStyle = k % 2 ? 'rgba(255,190,40,0.85)' : 'rgba(255,105,25,0.85)';
      ctx.beginPath();
      ctx.moveTo(q.x - s * 0.9, q.y);
      ctx.quadraticCurveTo(q.x + Math.sin(t + k) * s * 0.6, q.y - s * 3.2 * flick, q.x + s * 0.9, q.y);
      ctx.quadraticCurveTo(q.x, q.y + s * 0.9, q.x - s * 0.9, q.y);
      ctx.fill();
    });
  }
  if (!dead && !b.panic) {
    const neck = P[H_NECK];
    const head = P[H_HEAD];
    const hip = P[H_PELVIS];
    if (wrapped) {
      limb(ctx, [{ x: neck.x - s * 0.9, y: neck.y }, { x: neck.x + s * 0.9, y: neck.y }], s * 0.9, ['#c8423a', '#e0a83a', '#3f8f8a'][ent.id % 3], ink * 0.5);
      if (!role && !b.chief) {
        dot(ctx, head.x, head.y - s * 1.35, s * 0.85, '#b3473f', ink * 0.6);
        dot(ctx, head.x, head.y - s * 2.2, s * 0.35, '#f4ead2', ink * 0.4);
      }
    }
    // what they packed at home hangs from the belt
    if (b.flask) dot(ctx, hip.x - dir * s * 1.2, hip.y + s * 0.7, s * 0.7, '#8a5a32', ink * 0.6);
    if (b.lunch) dot(ctx, hip.x + dir * s * 1.2, hip.y + s * 0.6, s * 0.65, '#d8c8a0', ink * 0.6);
    // the old lean on a stick
    if (stageOf(b) === 'Elder' && b.act !== 'work' && b.act !== 'sleep' && !pail) {
      const hand = arms[1][2];
      const foot = Math.max(P[8].y, P[10].y);
      limb(ctx, [hand, { x: hand.x + dir * s * 0.8, y: foot }], s * 0.4, '#6b4a2e', ink * 0.6);
    }
    // out in the rain with something over their heads
    if (wardrobe.rain && wardrobe.woven && b.act !== 'work' && b.act !== 'sleep' && !b.swim) {
      const top = head.y - s * 4;
      limb(ctx, [arms[1][2], { x: head.x, y: top }], s * 0.3, '#5a3a24', ink * 0.4);
      ctx.fillStyle = ['#c8423a', '#35699c', '#3f7d6b', '#8a5aa0'][ent.id % 4];
      ctx.beginPath();
      ctx.arc(head.x, top, s * 3.2, Math.PI, 0);
      ctx.fill();
    }
  }

  // what this person is up to
  // danger shows before anything else, so there is time to help
  const icon = b.help ? '🆘' : b.alarm !== undefined ? '🚨' : perilOf(b) ?? (b.goal === 'heal' ? '🩹' : b.goal === 'warm' ? '🔥' : undefined) ?? (b.sip ? (b.drank ? '💧' : '🥪') : b.gave ? '🎁' : (b.cold ?? 0) > 60 && !b.indoors ? '🥶' : b.expecting !== undefined && !b.goal ? '🤰' : b.grief && !b.goal ? '💔' : b.idea ? '💡' : b.teaching && b.act === 'talk' ? '📖' : b.swim ? '🏊' : b.act === 'sleep' ? '💤' : ({ drink: '💧', eat: '🍎', gather: '🧺', stow: '🧺', swat: '🥾', catch: '🦀', watch: '😊', forage: '🍊', fish: '🎣', wood: '🪵', build: '🔨', farm: '🌱', sleep: '🛏️', shelter: '🏠', visit: '💬', help: '🤝', project: '🏛️', plant: '🎍', feast: '🎉', repair: '🔨', renovate: '🏗️', follow: '', flee: '🏃', douse: '🪣', dig: '⛏️', craft: '🛠️', store: '📦', harvest: '🌾', bridge: '🌉', invent: '⚒️', sow: '🌱', reap: '🌾', mill: '🔨', grind: '🌬️', bury: '⚰️', cure: '🏥', post: '', load: '🛒', draw: '🪣', pour: '🏠', rope: '🪢', forest: '🌱', pave: '🧱', raise: '🏗️', mend: '🕳️', drop: '⛏️', cart: '🛒', rig: '🛒', lay: '🛤️', order: '👑', deliver: '🌾', prospect: '🔦', mourn: '🕯️', mine: '⛏️', tunnel: '⛏️', haul: '🧺', bread: '🍞', clear: '✂️' } as Record<string, string>)[b.goal ?? '']);
  // an icon stays up through the short gap between two spells of the same work, so it does not blink
  const now = (animMs * 60) / 1000;
  let shown = icon;
  if (icon) lastIcon.set(b, { icon, until: now + 90 });
  else {
    const last = lastIcon.get(b);
    if (last && now < last.until && last.until - now <= 90) shown = last.icon;
  }
  if (!dead && shown && !b.panic) {
    ctx.font = `${Math.max(9, s * 3)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(shown, hd.x, Math.min(hd.y, mid.y) - s * 5);
  }
  // health and breath bars, only when they matter
  const bar = (frac: number, color: string, row: number) => {
    const wide = s * 5;
    const by = Math.min(hd.y, mid.y) - s * (3.4 + row * 1.1);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(hd.x - wide / 2, by, wide, s * 0.7);
    ctx.fillStyle = color;
    ctx.fillRect(hd.x - wide / 2, by, wide * Math.max(0, Math.min(1, frac)), s * 0.7);
  };
  if (!dead && b.health < 99) bar(b.health / 100, b.health < 35 ? '#ef4444' : '#4ade80', 0);
  if (!dead && (b.air ?? 600) < 590) bar((b.air ?? 600) / 600, '#38bdf8', 1);
  ctx.restore();
}
