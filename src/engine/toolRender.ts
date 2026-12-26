/** Hand tools, drawn from the grip upwards: the haft runs along -y and the working edge faces +x. */

export type ToolShape = 'axe' | 'hammer' | 'hoe' | 'shovel' | 'pick' | 'sickle';

const INK = '#1d1a24';
const WOOD = '#a8713a';
const WOOD_LIT = '#d29a5c';

/** Wooden heads are warm and dull, stone ones grey with a bright edge. */
const HEADS = { 1: ['#c58a4a', '#f0c285'], 2: ['#9aa2ae', '#eef2f7'], 3: ['#d9783a', '#ffd0a0'], 4: ['#5c6676', '#dfe8f5'] } as const;

export function drawTool(
  ctx: CanvasRenderingContext2D, shape: ToolShape, level: 1 | 2 | 3 | 4,
  x: number, y: number, s: number, dir: number, tilt: number
): void {
  const [face, edge] = HEADS[level];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir * s, s);
  ctx.rotate(tilt);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const line = (pts: number[], colour: string, wide: number) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = wide;
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    if (pts.length === 6) ctx.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]);
    else ctx.lineTo(pts[2], pts[3]);
    ctx.stroke();
  };
  const head = (path: () => void) => {
    ctx.beginPath();
    path();
    ctx.closePath();
    ctx.fillStyle = face;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.3;
    ctx.fill();
    ctx.stroke();
  };
  // the haft: outline, wood, then a light along one side
  const long = shape === 'sickle' || shape === 'hammer' ? 3 : 4.2;
  line([0, 1.1, 0, -long], INK, 1);
  line([0, 1.1, 0, -long], WOOD, 0.55);
  line([-0.1, 0.6, -0.1, -long + 0.4], WOOD_LIT, 0.18);

  const top = -long;
  if (shape === 'axe') {
    head(() => {
      ctx.moveTo(-0.5, top - 0.1);
      ctx.lineTo(0.5, top);
      ctx.quadraticCurveTo(1.4, top - 0.3, 2, top - 0.9);
      ctx.quadraticCurveTo(2.7, top + 0.6, 1.9, top + 2);
      ctx.quadraticCurveTo(1.3, top + 1.2, 0.3, top + 1.1);
      ctx.lineTo(-0.5, top + 1);
    });
    line([2, top - 0.6, 2.5, top + 0.6, 1.9, top + 1.7], edge, 0.3);
  } else if (shape === 'hammer') {
    head(() => ctx.rect(-1.5, top - 0.6, 3, 1.5));
    line([-1.2, top - 0.3, 1.2, top - 0.3], edge, 0.28);
  } else if (shape === 'pick') {
    head(() => {
      ctx.moveTo(-2.6, top + 1.4);
      ctx.quadraticCurveTo(0, top - 1.5, 2.6, top + 1.4);
      ctx.quadraticCurveTo(0, top + 0.4, -2.6, top + 1.4);
    });
    line([-1.9, top + 0.6, 0, top - 0.7, 1.9, top + 0.6], edge, 0.25);
  } else if (shape === 'hoe') {
    head(() => {
      ctx.moveTo(-0.4, top - 0.2);
      ctx.lineTo(1.7, top);
      ctx.lineTo(2.3, top + 2);
      ctx.lineTo(1, top + 2);
      ctx.lineTo(0.7, top + 0.8);
      ctx.lineTo(-0.4, top + 0.7);
    });
    line([1.1, top + 1.8, 2.1, top + 1.8], edge, 0.28);
  } else if (shape === 'shovel') {
    // a hand grip at the foot and a rounded blade at the head
    line([-0.8, 1.1, 0.8, 1.1], INK, 0.8);
    line([-0.8, 1.1, 0.8, 1.1], WOOD, 0.4);
    head(() => {
      ctx.moveTo(-1.2, top);
      ctx.lineTo(1.2, top);
      ctx.lineTo(1.1, top - 1.6);
      ctx.quadraticCurveTo(0, top - 3, -1.1, top - 1.6);
    });
    line([0, top, 0, top - 1.8], edge, 0.28);
  } else {
    line([0, top, 3.2, top - 2.2, 2.6, top + 1.4], INK, 0.95);
    line([0, top, 3.2, top - 2.2, 2.6, top + 1.4], face, 0.55);
    line([0.3, top - 0.1, 2.8, top - 1.6, 2.6, top + 1], edge, 0.16);
  }
  // cord lashing the head on
  if (shape !== 'shovel' && shape !== 'sickle') {
    line([-0.45, top + 0.5, 0.45, top + 0.9], '#e8d9a8', 0.22);
    line([-0.45, top + 0.9, 0.45, top + 0.5], '#e8d9a8', 0.22);
  }
  ctx.restore();
}
