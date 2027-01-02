import type { Scene } from '../types/sandbox';
import { MAT, ViewMode } from '../types/sandbox';
import { PART_COLOR, PART_MIN, TREE_PART_COLOR, WHEAT_PART_COLOR, STONE_BLOCK, STONE_MORTAR, STONE_QUOIN, PART } from './plantShape';
import { EffectsSystem } from './effects';
import { GRAIN_GLSL } from './materialTexture';
import { GLYPH_GLSL } from './glyphs';
import { ElectronicsSolver } from './electronics';
import { buildPaletteTextureData } from './materialsTable';
import {
  RENDER_EDGE_HIGHLIGHT,
  RENDER_EDGE_SHADOW,
  RENDER_GAS_DRIFT_SPEED,
  RENDER_HEAT_BLEED_STRENGTH,
  RENDER_LIQUID_SURFACE_BOOST,
  RENDER_LUMA_VARIANCE,
} from './tuning';

export type ShaderRenderMode = ViewMode | 'debug';

const QUAD_VERTS = new Float32Array([
  -1, 1, 0, 0,
  1, 1, 1, 0,
  -1, -1, 0, 1,
  1, 1, 1, 0,
  1, -1, 1, 1,
  -1, -1, 0, 1,
]);

const PASS2_VERTS = new Float32Array([
  -1, 1, 0, 1,
  1, 1, 1, 1,
  -1, -1, 0, 0,
  1, 1, 1, 1,
  1, -1, 1, 0,
  -1, -1, 0, 0,
]);

const FULLSCREEN_VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;
out vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const SHADE_FRAG_SRC = `#version 300 es
precision highp float;

uniform sampler2D uCellTex;
uniform sampler2D uPaletteTex;
uniform vec2 uGridSize;
uniform int uMode; // 0 = normal, 1 = heat, 2 = electric, 3 = debug
uniform float uTime;
uniform float uTick;
uniform float uLumaVar;
uniform float uEdgeHighlight;
uniform float uEdgeShadow;
uniform float uLiquidSurfaceBoost;
uniform float uHeatBleedStrength;
uniform float uGasDriftSpeed;
uniform float uScene; // 1 when the world has scenery behind it
uniform vec4 uCave;

in vec2 vUv;
out vec4 outColor;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
${GRAIN_GLSL}${GLYPH_GLSL}
float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float bayer4x4(ivec2 p) {
  int x = p.x & 3;
  int y = p.y & 3;
  int idx = (y << 2) | x;
  // Row-major normalized Bayer 4x4 threshold matrix [0..15]/16
  if (idx == 0) return 0.0 / 16.0;
  if (idx == 1) return 8.0 / 16.0;
  if (idx == 2) return 2.0 / 16.0;
  if (idx == 3) return 10.0 / 16.0;
  if (idx == 4) return 12.0 / 16.0;
  if (idx == 5) return 4.0 / 16.0;
  if (idx == 6) return 14.0 / 16.0;
  if (idx == 7) return 6.0 / 16.0;
  if (idx == 8) return 3.0 / 16.0;
  if (idx == 9) return 11.0 / 16.0;
  if (idx == 10) return 1.0 / 16.0;
  if (idx == 11) return 9.0 / 16.0;
  if (idx == 12) return 15.0 / 16.0;
  if (idx == 13) return 7.0 / 16.0;
  if (idx == 14) return 13.0 / 16.0;
  return 5.0 / 16.0;
}

float heatQToC(float qByte) {
  float q = floor(qByte * 255.0 + 0.5);
  if (q <= 15.0) return -220.0 + q * 10.0;
  if (q <= 191.0) return q - 80.0;
  return 120.0 + (q - 192.0) * 40.0;
}

vec3 blackbodyGlow(float tempC) {
  if (tempC < 320.0) return vec3(0.0);
  float t = clamp((tempC - 320.0) / 1750.0, 0.0, 1.0);
  if (t < 0.35) {
    float u = t / 0.35;
    return mix(vec3(0.66, 0.05, 0.02), vec3(1.0, 0.36, 0.05), u);
  }
  if (t < 0.72) {
    float u = (t - 0.35) / 0.37;
    return mix(vec3(1.0, 0.36, 0.05), vec3(1.0, 0.86, 0.32), u);
  }
  float u = (t - 0.72) / 0.28;
  return mix(vec3(1.0, 0.86, 0.32), vec3(1.0, 0.97, 0.88), u);
}

vec4 fetchCell(ivec2 coord, ivec2 maxCoord) {
  ivec2 cc = clamp(coord, ivec2(0), maxCoord);
  return texelFetch(uCellTex, cc, 0);
}

vec4 fetchPal(int matId, int row) {
  return texelFetch(uPaletteTex, ivec2(matId, row), 0);
}

float stateOcclusion(int stateClass) {
  if (stateClass == 1) return 1.0;   // Solid
  if (stateClass == 2) return 0.72;  // Powder
  if (stateClass == 3) return 0.36;  // Liquid
  return 0.0;                        // Empty or Gas
}

vec3 evalCellGlowEmission(ivec2 coord, ivec2 maxCoord) {
  if (coord.x < 0 || coord.y < 0 || coord.x > maxCoord.x || coord.y > maxCoord.y) {
    return vec3(0.0);
  }
  vec4 cell = texelFetch(uCellTex, coord, 0);
  int id = int(floor(cell.r * 255.0 + 0.5));
  if (id == 0) return vec3(0.0);
  vec4 pFlags = fetchPal(id, 2);
  int tag = int(floor(pFlags.b * 255.0 + 0.5));
  float tempC = heatQToC(cell.b);

  if (tag == 1) return vec3(1.0, 0.52, 0.12) * 1.15; // Fire
  if (tag == 2) return vec3(0.32, 0.78, 1.0) * 1.15; // Blue fire
  if (tag == 15) {
    float hot = clamp((tempC - 700.0) / 700.0, 0.35, 1.0);
    return vec3(1.0, 0.44, 0.08) * (0.9 + 0.45 * hot); // Lava
  }
  if (tag == 3) {
    float volt = float(int(floor(cell.a * 255.0 + 0.5)) >> 3) * 0.5;
    if (volt > 1.0) return vec3(1.0, 0.25, 0.58) * 0.9;
  }
  if (tag == 4) {
    float volt = float(int(floor(cell.a * 255.0 + 0.5)) >> 3) * 0.5;
    if (volt > 1.0) return vec3(0.72, 0.42, 1.0) * 0.85;
  }
  if (tag == 11) {
    float volt = float(int(floor(cell.a * 255.0 + 0.5)) >> 3) * 0.5;
    if (volt > 1.0) return vec3(0.2, 0.55, 1.0) * 0.8; // Live wire glow
  }
  if (tag == 14) return vec3(0.55, 0.48, 1.0) * 0.65; // Portal
  if (id == ${MAT.URANIUM}) return vec3(0.25, 0.92, 0.32) * 0.42;
  if (tempC >= 320.0) {
    float k = clamp((tempC - 320.0) / 1100.0, 0.15, 1.0);
    return blackbodyGlow(tempC) * (0.45 + 0.65 * k);
  }
  return vec3(0.0);
}

vec3 infraredColor(float avgT) {
  if (avgT < -10.0) {
    float c = clamp((-avgT - 10.0) / 180.0, 0.0, 1.0);
    return vec3(8.0 / 255.0, (24.0 + c * 110.0) / 255.0, (70.0 + c * 185.0) / 255.0);
  }
  if (avgT < 40.0) {
    float c = clamp((avgT - 10.0) / 30.0, 0.0, 1.0);
    return vec3((22.0 + c * 65.0) / 255.0, 4.0 / 255.0, 10.0 / 255.0);
  }
  if (avgT < 250.0) {
    float c = (avgT - 40.0) / 210.0;
    return vec3((87.0 + c * 168.0) / 255.0, (6.0 + c * 32.0) / 255.0, 4.0 / 255.0);
  }
  if (avgT < 850.0) {
    float c = (avgT - 250.0) / 600.0;
    return vec3(1.0, (38.0 + c * 155.0) / 255.0, (c * 12.0) / 255.0);
  }
  float c = clamp((avgT - 850.0) / 900.0, 0.0, 1.0);
  return vec3(1.0, (193.0 + c * 60.0) / 255.0, (12.0 + c * 175.0) / 255.0);
}

void main() {
  ivec2 maxCoord = ivec2(uGridSize) - 1;
  ivec2 c = clamp(ivec2(vUv * uGridSize), ivec2(0), maxCoord);
  vec4 cell = texelFetch(uCellTex, c, 0);
  int id = int(floor(cell.r * 255.0 + 0.5));
  int dataByte = int(floor(cell.g * 255.0 + 0.5));
  float tempC = heatQToC(cell.b);
  int elecByte = int(floor(cell.a * 255.0 + 0.5));
  // growing wheat is drawn over the grid as stalks (farmDraw.ts), so its cells stay open air
  if (uMode == 0 && id == ${MAT.WHEAT} && elecByte >= ${PART_MIN}) { id = 0; elecByte = 0; }
  float cellVolt = float(elecByte >> 3) * 0.5;
  int cellBus = elecByte & 7;

  float dither = bayer4x4(c) - 0.5;

  // ======================== HEAT (INFRARED) MODE ========================
  if (uMode == 1) {
    float t = tempC * 2.0;
    float cnt = 2.0;
    if (c.x > 0) { t += heatQToC(texelFetch(uCellTex, c + ivec2(-1, 0), 0).b); cnt += 1.0; }
    if (c.x < maxCoord.x) { t += heatQToC(texelFetch(uCellTex, c + ivec2(1, 0), 0).b); cnt += 1.0; }
    if (c.y > 0) { t += heatQToC(texelFetch(uCellTex, c + ivec2(0, -1), 0).b); cnt += 1.0; }
    if (c.y < maxCoord.y) { t += heatQToC(texelFetch(uCellTex, c + ivec2(0, 1), 0).b); cnt += 1.0; }
    vec3 ir = infraredColor(t / cnt);
    if (id != 0) {
      ir = max(vec3(0.0), ir - vec3(20.0 / 255.0, 14.0 / 255.0, 0.0));
    }
    ir += dither * (3.0 / 255.0);
    outColor = vec4(clamp(ir, 0.0, 1.0), 1.0);
    return;
  }

  // ======================== DEBUG MODE ========================
  if (uMode == 3) {
    vec3 dbg;
    if (id == 0) {
      dbg = vec3(0.08, 0.09, 0.14);
    } else {
      float fi = float(id);
      dbg = vec3(
        0.25 + 0.72 * hash11(fi * 17.3 + 1.1),
        0.25 + 0.72 * hash11(fi * 31.7 + 2.3),
        0.25 + 0.72 * hash11(fi * 53.1 + 4.7)
      );
      if (dataByte > 0) dbg = mix(dbg, vec3(1.0), 0.2);
    }
    if ((c.x & 31) == 0 || (c.y & 31) == 0) {
      dbg = mix(dbg, vec3(0.55, 0.75, 1.0), 0.25);
    }
    outColor = vec4(clamp(dbg, 0.0, 1.0), 1.0);
    return;
  }

  // ======================== BACKGROUND FIELD ========================
  vec2 normCentered = (vUv - 0.5) * 2.0;
  float vigDist = min(1.0, length(normCentered) * 0.74);
  vec3 bgColor;
  if (uMode == 2) {
    bgColor = vec3(24.0 - vigDist * 8.0, 22.0 - vigDist * 7.0, 52.0 - vigDist * 16.0) / 255.0;
  } else {
    bgColor = vec3(52.0 - vigDist * 18.0, 44.0 - vigDist * 15.0, 102.0 - vigDist * 28.0) / 255.0;
  }
  if (uScene > 0.5 && uMode == 0) {
    float fx = float(c.x);
    float fy = float(c.y);
    // far range with snow on its peaks, then green hills in front of it
    float far = 66.0 + 15.0 * sin(fx * 0.031) + 9.0 * sin(fx * 0.077 + 2.0) + 2.0 * sin(fx * 0.31);
    float near = 98.0 + 7.0 * sin(fx * 0.052 + 1.3) + 4.0 * sin(fx * 0.127);
    if (fy > far) bgColor = mix(bgColor, vec3(96.0, 98.0, 160.0) / 255.0, 0.55);
    if (fy > far && fy < far + 4.0 && far < 58.0) bgColor = mix(bgColor, vec3(214.0, 222.0, 245.0) / 255.0, 0.55);
    if (fy > near) bgColor = mix(bgColor, vec3(52.0, 110.0, 92.0) / 255.0, 0.6);
    // inside the mine it is rock all round
    if (fx >= uCave.x && fy >= uCave.y && fx <= uCave.z && fy <= uCave.w) {
      float rock = step(0.72, hash11(floor(fx / 3.0) * 7.1 + floor(fy / 2.0) * 13.7));
      bgColor = (vec3(38.0, 30.0, 34.0) + rock * vec3(12.0, 10.0, 10.0)) / 255.0;
    }
  }
  bgColor += dither * (3.5 / 255.0);

  // Neighbor thermal / emissive light bleed (illuminates adjacent cells and nearby air)
  vec3 bleed = vec3(0.0);
  if (uMode == 0) {
    bleed += evalCellGlowEmission(c + ivec2(-1, 0), maxCoord) * 0.22;
    bleed += evalCellGlowEmission(c + ivec2(1, 0), maxCoord) * 0.22;
    bleed += evalCellGlowEmission(c + ivec2(0, -1), maxCoord) * 0.22;
    bleed += evalCellGlowEmission(c + ivec2(0, 1), maxCoord) * 0.22;
    bleed += evalCellGlowEmission(c + ivec2(-1, -1), maxCoord) * 0.12;
    bleed += evalCellGlowEmission(c + ivec2(1, -1), maxCoord) * 0.12;
    bleed += evalCellGlowEmission(c + ivec2(-1, 1), maxCoord) * 0.12;
    bleed += evalCellGlowEmission(c + ivec2(1, 1), maxCoord) * 0.12;
    bleed += evalCellGlowEmission(c + ivec2(-2, 0), maxCoord) * 0.08;
    bleed += evalCellGlowEmission(c + ivec2(2, 0), maxCoord) * 0.08;
    bleed += evalCellGlowEmission(c + ivec2(0, -2), maxCoord) * 0.08;
    bleed += evalCellGlowEmission(c + ivec2(0, 2), maxCoord) * 0.08;
    bleed *= uHeatBleedStrength;
    bleed = max(vec3(0.0), bleed + vec3(dither * (2.5 / 255.0) * min(1.0, length(bleed) * 4.0)));
  }

  if (id == 0) {
    outColor = vec4(clamp(bgColor + bleed, 0.0, 1.0), 1.0);
    return;
  }

  // 1. Palette color + dynamic material state overrides
  vec4 pColor = fetchPal(id, 0);
  vec4 pProp = fetchPal(id, 1);
  vec4 pFlags = fetchPal(id, 2);
  int stateClass = int(floor(pProp.a * 255.0 + 0.5));
  int tag = int(floor(pFlags.b * 255.0 + 0.5));
  int flagsHi = int(floor(pFlags.g * 255.0 + 0.5));
  bool isElectronic = (flagsHi & 4) != 0; // MFLAG_ELECTRONIC = 1 << 10 => bit 2 of high byte

  vec3 col = pColor.rgb;
  float alpha = pColor.a;
  float cellIdx = float(c.y) * uGridSize.x + float(c.x);

  if (tag == 1) {
    // FIRE animated blackbody flicker
    float flick = sin(uTick * 0.4 + cellIdx) * 0.1;
    col = vec3(1.0, clamp(0.57 + flick, 0.24, 0.94), clamp(0.11 + flick * 0.5, 0.04, 0.35));
  } else if (tag == 2) {
    // BLUE_FIRE animated flicker
    float flick = sin(uTick * 0.5 + cellIdx) * 0.1;
    col = vec3(max(0.16, 0.34 + flick), min(1.0, 0.75 + flick), 1.0);
  } else if (tag == 3 && cellVolt > 1.0) {
    col = vec3(1.0, 72.0 / 255.0, 138.0 / 255.0);
    alpha = 0.85;
  } else if (tag == 4 && cellVolt > 1.0) {
    col = vec3(188.0 / 255.0, 112.0 / 255.0, 1.0);
    alpha = 0.85;
  } else if (tag == 5) {
    col = cellVolt >= 3.0 ? vec3(1.0, 0.28, 0.25) : vec3(0.42, 0.15, 0.17);
  } else if (tag == 6) {
    col = cellVolt >= 3.0 ? vec3(16.0 / 255.0, 18.0 / 255.0, 24.0 / 255.0) : vec3(178.0 / 255.0, 202.0 / 255.0, 220.0 / 255.0);
  } else if (tag == 7) {
    if (cellBus == 0) {
      col = vec3(56.0 / 255.0, 58.0 / 255.0, 72.0 / 255.0);
    } else {
      col = vec3(
        (cellBus & 1) != 0 ? 1.0 : 0.11,
        (cellBus & 2) != 0 ? 1.0 : 0.11,
        (cellBus & 4) != 0 ? 1.0 : 0.11
      );
    }
  } else if (tag == 8) {
    if (dataByte == 0) col = vec3(242.0 / 255.0, 240.0 / 255.0, 232.0 / 255.0);
    else if (dataByte == 1) col = vec3(178.0 / 255.0, 176.0 / 255.0, 170.0 / 255.0);
    else if (dataByte == 2) col = vec3(98.0 / 255.0, 98.0 / 255.0, 96.0 / 255.0);
    else col = vec3(24.0 / 255.0, 24.0 / 255.0, 28.0 / 255.0);
  } else if (tag == 9) {
    col = dataByte > 0 ? vec3(74.0 / 255.0, 222.0 / 255.0, 128.0 / 255.0) : vec3(132.0 / 255.0, 140.0 / 255.0, 158.0 / 255.0);
  } else if (tag == 10 && dataByte == 1) {
    col = vec3(54.0 / 255.0, 62.0 / 255.0, 88.0 / 255.0);
  } else if (tag == 11) {
    if (cellVolt >= 1.0) {
      // Live current shows as electric blue, brighter with voltage
      float boost = clamp(0.55 + cellVolt / 12.0, 0.0, 1.0);
      col = mix(col, vec3(0.22, 0.62, 1.0), boost);
      col += vec3(0.0, 0.08, 0.12) * boost * (0.6 + 0.4 * sin(uTick * 0.35 + cellIdx * 0.7));
    }
  } else if (tag == 12) {
    if (cellVolt >= 1.0) {
      float boost = clamp(cellVolt / 12.0, 0.0, 1.0);
      col = mix(col, vec3(1.0, 218.0 / 255.0, 88.0 / 255.0), boost);
    }
  } else if (tag == 13 && cellBus > 0) {
    col = vec3(124.0 / 255.0, 224.0 / 255.0, 1.0);
  } else if (tag == 14) {
    float pulse = sin(uTick * 0.25 + float(c.x + c.y)) * 0.11;
    col = clamp(col + vec3(pulse, pulse, 0.0), 0.0, 1.0);
  } else if (tag == 16) {
    // Diamond: cut facets in two diagonal directions, bright facet edges, a slow shimmer and rare sparkles
    float da = float(c.x + c.y);
    float db = float(c.x - c.y);
    float fa = floor(da / 9.0);
    float fb = floor(db / 9.0);
    float fh = hash21(vec2(fa, fb) + 3.7);
    vec3 deepC = vec3(0.30, 0.74, 0.92);
    vec3 lightC = vec3(0.80, 0.97, 1.0);
    vec3 violetC = vec3(0.60, 0.56, 0.96);
    col = mix(deepC, lightC, fh);
    col = mix(col, violetC, smoothstep(0.75, 1.0, hash21(vec2(fb, fa) + 9.1)) * 0.55);
    float edge = (mod(da, 9.0) < 1.0 || mod(db, 9.0) < 1.0) ? 1.0 : 0.0;
    col = mix(col, vec3(1.0), edge * 0.5);
    float sweep = fract((da - uTime * 14.0) / 64.0);
    float band = smoothstep(0.0, 0.05, sweep) * (1.0 - smoothstep(0.05, 0.15, sweep));
    col += vec3(0.5, 0.7, 0.8) * band * 0.55;
    float sp = hash21(vec2(c) + floor(uTime * 3.0));
    if (sp > 0.985) col = vec3(1.0);
  }

  // grown plants: elecByte holds the part (leaf, petal, stem...)
  if (elecByte >= ${PART_MIN} && (id == ${MAT.GRASS} || id == ${MAT.FLOWER} || id == ${MAT.BAMBOO} || id == ${MAT.WOOD})) {
    ${Object.entries(PART_COLOR).map(([part, c]) => `if (elecByte == ${part}) col = vec3(${c.join('.0, ')}.0) / 255.0;`).join('\n    ')}
  }

  if (elecByte >= ${PART_MIN} && id == ${MAT.WHEAT}) {
    ${Object.entries(WHEAT_PART_COLOR).map(([part, c]) => `if (elecByte == ${part}) col = vec3(${c.join('.0, ')}.0) / 255.0;`).join('\n    ')}
  }

  if (elecByte >= ${PART_MIN} && id == ${MAT.TREE}) {
    ${Object.entries(TREE_PART_COLOR).map(([part, c]) => `if (elecByte == ${part}) col = vec3(${c.join('.0, ')}.0) / 255.0;`).join('\n    ')}
  }

  // stone house walls: courses of blocks with mortar joints (see stonePartColor)
  if (elecByte >= ${PART_MIN} && id == ${MAT.STONE}) {
    bool joint = c.y % 3 == 0 || (c.x + ((c.y / 3) % 2) * 3) % 6 == 0;
    vec3 blockC = elecByte == ${PART.BEAM} ? vec3(${STONE_QUOIN.join('.0, ')}.0) : vec3(${STONE_BLOCK.join('.0, ')}.0);
    col = (joint ? vec3(${STONE_MORTAR.join('.0, ')}.0) : blockC) / 255.0;
  }

  // rolled steel: smooth brushed girder with plate seams, rivets and a diagonal sheen (see steelShade)
  bool isSteel = uMode == 0 && id == ${MAT.METAL};
  if (isSteel) {
    int row = c.y % 8;
    int column = c.x % 16;
    float k = (hash21(vec2(float((c.x + c.y * 7) / 6), float(c.y))) - 0.5) * 0.07;
    if (row == 0) k += 0.22;
    else if (row == 1) k += 0.09;
    else if (row == 6) k -= 0.07;
    else if (row == 7) k -= 0.24;
    if (column == 0) k -= 0.18;
    else if (column == 1) k += 0.11;
    bool rivetColumn = column == 3 || column == 13;
    if (rivetColumn && row == 3) k += 0.34;
    if (rivetColumn && row == 4) k -= 0.26;
    float sheen = abs(float((c.x - c.y + 4800) % 48) - 24.0);
    k += max(0.0, 1.0 - sheen / 7.0) * 0.17;
    col *= 1.0 + k;
  }

  // brickwork, planks, rock and glints (see materialTexture)
  if (uMode == 0 && elecByte < ${PART_MIN}) col *= 1.0 + grainOf(id, c);
  if (uMode == 0) col *= 1.0 + glyphOf(id, c, dot(col, vec3(0.3, 0.6, 0.1)));

  // 2. Stable per-cell color variation from hash of cell index (+/- 6% luminance)
  float cellHash = hash11(cellIdx * 1.13 + 7.91) * 2.0 - 1.0;
  float varAmt = uLumaVar * clamp(pProp.r * 2.0, 0.35, 1.0);
  if (!isSteel) col *= (1.0 + cellHash * varAmt);

  // Neighbor lookups for top-left / bottom-right edge bevels and liquid surface line
  int topId = c.y > 0 ? int(floor(texelFetch(uCellTex, c + ivec2(0, -1), 0).r * 255.0 + 0.5)) : 0;
  int leftId = c.x > 0 ? int(floor(texelFetch(uCellTex, c + ivec2(-1, 0), 0).r * 255.0 + 0.5)) : 0;
  int botId = c.y < maxCoord.y ? int(floor(texelFetch(uCellTex, c + ivec2(0, 1), 0).r * 255.0 + 0.5)) : 0;
  int rightId = c.x < maxCoord.x ? int(floor(texelFetch(uCellTex, c + ivec2(1, 0), 0).r * 255.0 + 0.5)) : 0;

  int topState = topId == 0 ? 0 : int(floor(fetchPal(topId, 1).a * 255.0 + 0.5));
  int leftState = leftId == 0 ? 0 : int(floor(fetchPal(leftId, 1).a * 255.0 + 0.5));
  int botState = botId == 0 ? 0 : int(floor(fetchPal(botId, 1).a * 255.0 + 0.5));
  int rightState = rightId == 0 ? 0 : int(floor(fetchPal(rightId, 1).a * 255.0 + 0.5));

  // 3. Edge shading: light on top-left edges, shade on bottom-right edges
  if (uMode == 0 && pProp.g > 0.01) {
    float selfOcc = stateOcclusion(stateClass);
    float topOcc = stateOcclusion(topState);
    float leftOcc = stateOcclusion(leftState);
    float botOcc = stateOcclusion(botState);
    float rightOcc = stateOcclusion(rightState);

    float bevel = pProp.g;
    bool topExposed = selfOcc > topOcc + 0.05;
    bool leftExposed = selfOcc > leftOcc + 0.05;
    bool botExposed = selfOcc > botOcc + 0.05;
    bool rightExposed = selfOcc > rightOcc + 0.05;

    // Crisp subtle seam between distinct solid materials too
    if (!topExposed && stateClass == 1 && topId != id && topState == 1) {
      col += bevel * 0.07;
    }
    if (!leftExposed && stateClass == 1 && leftId != id && leftState == 1) {
      col += bevel * 0.06;
    }

    if (topExposed || leftExposed) {
      float cornerBoost = (topExposed && leftExposed) ? 1.25 : 1.0;
      col += bevel * uEdgeHighlight * cornerBoost * vec3(0.95, 0.97, 1.0);
    }
    if (botExposed || rightExposed) {
      float cornerShade = (botExposed && rightExposed) ? 1.2 : 1.0;
      col *= (1.0 - bevel * uEdgeShadow * cornerShade);
    }
  }

  // 4. Heat glow (dark red -> orange -> yellow -> white by temperature) + neighbor bleed
  if (uMode == 0 && tag != 1 && tag != 2) {
    if (tempC >= 320.0) {
      float ht = clamp((tempC - 320.0) / 1400.0, 0.0, 1.0);
      vec3 gCol = blackbodyGlow(tempC);
      float gMix = clamp(0.28 + ht * 0.66, 0.0, 0.93);
      col = mix(col, gCol, gMix);
    }
    // Add subtle neighbor emissive light bleed (toned down on already blinding cells)
    col += bleed * 0.65;
  }

  // 4b. Cold: frozen things take on an icy blue tint, frost speckles and a white rime on exposed edges
  if (uMode == 0 && id != 0 && tempC < -5.0 && stateClass != 4 && tag != 1 && tag != 2) {
    float cold = clamp((-tempC - 5.0) / 130.0, 0.0, 1.0);
    vec3 frost = vec3(0.70, 0.88, 1.0);
    col = mix(col, col * vec3(0.78, 0.92, 1.08) + vec3(0.0, 0.03, 0.07), cold * 0.7);
    float fh = fract(sin(dot(vec2(c) + floor(uTime * 0.6), vec2(12.9898, 78.233))) * 43758.5453);
    if (fh > 0.9 - cold * 0.12) col = mix(col, vec3(1.0), 0.35 + cold * 0.4);
    if (topState == 0 || topState == 4) col = mix(col, frost, 0.35 + cold * 0.5);
    col = mix(col, frost, cold * 0.22);
  }

  // 5. 4x4 Bayer dithering on gradients / shading
  col += dither * (2.0 / 255.0);

  // 5b. Liquid depth: deeper water darkens and saturates, shallow water stays clear
  if (uMode == 0 && stateClass == 3 && tag != 15) {
    int depth = 0;
    for (int k = 1; k <= 12; k++) {
      if (c.y - k < 0) break;
      int aid = int(floor(texelFetch(uCellTex, c + ivec2(0, -k), 0).r * 255.0 + 0.5));
      if (aid == 0) break;
      int ast = int(floor(fetchPal(aid, 1).a * 255.0 + 0.5));
      if (ast != 3) break;
      depth++;
    }
    float dk = float(depth) / 12.0;
    col = mix(col, col * vec3(0.55, 0.68, 0.9), dk * 0.85);
  }

  // 6. Liquids get a 1-pixel brighter surface line
  if (uMode == 0 && stateClass == 3) {
    if (c.y == 0 || topState == 0 || topState == 4) {
      if (tag == 15) {
        col = mix(col * 1.22, vec3(1.0, 0.82, 0.28), 0.35);
      } else {
        col = mix(col * (1.0 + uLiquidSurfaceBoost), vec3(0.84, 0.96, 1.0), 0.28);
      }
    }
  }

  // 7. Gases are alpha-blended with slow noise drift; transparent cells blend background
  if (stateClass == 4) {
    float drift = valueNoise(vec2(c) * 0.24 + vec2(uTime * uGasDriftSpeed, -uTime * uGasDriftSpeed * 1.35));
    float gasAlpha = clamp(alpha * (0.64 + 0.56 * drift), 0.14, 0.92);
    col = mix(bgColor + bleed, col, gasAlpha);
  } else if (alpha < 0.995 && uMode == 0) {
    col = mix(bgColor + bleed, col, alpha);
  }

  if (uMode == 2 && !isElectronic) {
    col *= vec3(0.28, 0.28, 0.34);
  }

  // dissolved acid tints the water; the tint fades as it spreads through more of it
  if (dataByte > 0 && (id == ${MAT.WATER} || id == ${MAT.SALT_WATER})) {
    // visible across the whole range: faint teal when weak, nearly acid green when concentrated
    float strength = clamp(float(dataByte) / 190.0, 0.0, 1.0);
    col = mix(col, vec3(0.50, 0.96, 0.30), pow(strength, 0.75) * 0.92);
  }

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const UPSCALE_VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;
out vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const UPSCALE_FRAG_SRC = `#version 300 es
precision highp float;

uniform sampler2D uShadedTex;
uniform vec2 uGridSize;
uniform vec2 uCanvasSize;

in vec2 vUv;
out vec4 outColor;

void main() {
  vec2 texel = vUv * uGridSize;
  vec2 scale = uCanvasSize / uGridSize;

  // Nearest-neighbour upscale when near integer zoom scales; sharp bilinear (pixel-AA) at fractional scales
  bool nearIntX = abs(scale.x - floor(scale.x + 0.5)) < 0.02;
  bool nearIntY = abs(scale.y - floor(scale.y + 0.5)) < 0.02;

  vec2 sampleUv;
  if (nearIntX && nearIntY) {
    sampleUv = (floor(texel) + 0.5) / uGridSize;
  } else {
    vec2 i = floor(texel - 0.5);
    vec2 f = texel - (i + 0.5);
    vec2 aa = clamp((f - 0.5) * scale + 0.5, 0.0, 1.0);
    sampleUv = (i + 0.5 + aa) / uGridSize;
  }

  outColor = texture(uShadedTex, sampleUv);
}
`;

const FX_VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aQuadUv;
layout(location = 2) in vec4 aColor;

uniform vec2 uGridSize;

out vec2 vQuadUv;
out vec4 vColor;

void main() {
  vQuadUv = aQuadUv;
  vColor = aColor;
  vec2 clip = vec2(
    (aPos.x / uGridSize.x) * 2.0 - 1.0,
    1.0 - (aPos.y / uGridSize.y) * 2.0
  );
  gl_Position = vec4(clip, 0.0, 1.0);
}
`;

const FX_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vQuadUv;
in vec4 vColor;
out vec4 outColor;

void main() {
  // vQuadUv is in [-1, 1] across quad/segment cross-section; soft radial / beam falloff
  float dist = length(vQuadUv);
  float falloff = smoothstep(1.0, 0.0, dist);
  float intensity = falloff * falloff;
  outColor = vec4(vColor.rgb, vColor.a * intensity);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('WebGL2 shader creation failed');
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || 'unknown error';
    gl.deleteShader(sh);
    throw new Error(`Shader compile error: ${log}`);
  }
  return sh;
}

function linkProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error('WebGL2 program creation failed');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'unknown error';
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${log}`);
  }
  return prog;
}

// Max additive quads per frame: flashes + sparks + embers + tracers + laser beams + lightning arc segments
const MAX_FX_QUADS = 12000;
const FLOATS_PER_VERT = 8; // x, y, u, v, r, g, b, a
const VERTS_PER_QUAD = 6;

export class WebGL2SandboxRenderer {
  private readonly gl: WebGL2RenderingContext;

  private readonly shadeProg: WebGLProgram;
  private readonly upscaleProg: WebGLProgram;
  private readonly fxProg: WebGLProgram;

  private readonly cellTex: WebGLTexture;
  private readonly paletteTex: WebGLTexture;
  private readonly fboTex: WebGLTexture;
  private readonly fbo: WebGLFramebuffer;

  private readonly shadeVao: WebGLVertexArrayObject;
  private readonly upscaleVao: WebGLVertexArrayObject;
  private readonly fxVao: WebGLVertexArrayObject;
  private readonly fxVbo: WebGLBuffer;
  private readonly fxVertData = new Float32Array(MAX_FX_QUADS * VERTS_PER_QUAD * FLOATS_PER_VERT);

  private gridW = 0;
  private gridH = 0;

  // Cached uniform locations
  private readonly uShadeCellTex: WebGLUniformLocation | null;
  private readonly uShadePaletteTex: WebGLUniformLocation | null;
  private readonly uShadeGridSize: WebGLUniformLocation | null;
  private readonly uShadeMode: WebGLUniformLocation | null;
  private readonly uShadeTime: WebGLUniformLocation | null;
  private readonly uShadeTick: WebGLUniformLocation | null;
  private readonly uShadeLumaVar: WebGLUniformLocation | null;
  private readonly uShadeEdgeHi: WebGLUniformLocation | null;
  private readonly uShadeEdgeSh: WebGLUniformLocation | null;
  private readonly uShadeLiqSurf: WebGLUniformLocation | null;
  private readonly uShadeBleed: WebGLUniformLocation | null;
  private readonly uShadeGasDrift: WebGLUniformLocation | null;
  private readonly uShadeScene: WebGLUniformLocation | null;
  private readonly uShadeCave: WebGLUniformLocation | null;

  private readonly uUpShadedTex: WebGLUniformLocation | null;
  private readonly uUpGridSize: WebGLUniformLocation | null;
  private readonly uUpCanvasSize: WebGLUniformLocation | null;

  private readonly uFxGridSize: WebGLUniformLocation | null;

  constructor(canvas: HTMLCanvasElement, gridW: number, gridH: number) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 context unavailable');
    }
    this.gl = gl;

    this.shadeProg = linkProgram(gl, FULLSCREEN_VERT_SRC, SHADE_FRAG_SRC);
    this.upscaleProg = linkProgram(gl, UPSCALE_VERT_SRC, UPSCALE_FRAG_SRC);
    this.fxProg = linkProgram(gl, FX_VERT_SRC, FX_FRAG_SRC);

    this.uShadeCellTex = gl.getUniformLocation(this.shadeProg, 'uCellTex');
    this.uShadePaletteTex = gl.getUniformLocation(this.shadeProg, 'uPaletteTex');
    this.uShadeGridSize = gl.getUniformLocation(this.shadeProg, 'uGridSize');
    this.uShadeMode = gl.getUniformLocation(this.shadeProg, 'uMode');
    this.uShadeTime = gl.getUniformLocation(this.shadeProg, 'uTime');
    this.uShadeTick = gl.getUniformLocation(this.shadeProg, 'uTick');
    this.uShadeLumaVar = gl.getUniformLocation(this.shadeProg, 'uLumaVar');
    this.uShadeEdgeHi = gl.getUniformLocation(this.shadeProg, 'uEdgeHighlight');
    this.uShadeEdgeSh = gl.getUniformLocation(this.shadeProg, 'uEdgeShadow');
    this.uShadeLiqSurf = gl.getUniformLocation(this.shadeProg, 'uLiquidSurfaceBoost');
    this.uShadeBleed = gl.getUniformLocation(this.shadeProg, 'uHeatBleedStrength');
    this.uShadeGasDrift = gl.getUniformLocation(this.shadeProg, 'uGasDriftSpeed');
    this.uShadeScene = gl.getUniformLocation(this.shadeProg, 'uScene');
    this.uShadeCave = gl.getUniformLocation(this.shadeProg, 'uCave');

    this.uUpShadedTex = gl.getUniformLocation(this.upscaleProg, 'uShadedTex');
    this.uUpGridSize = gl.getUniformLocation(this.upscaleProg, 'uGridSize');
    this.uUpCanvasSize = gl.getUniformLocation(this.upscaleProg, 'uCanvasSize');

    this.uFxGridSize = gl.getUniformLocation(this.fxProg, 'uGridSize');

    // Create full-screen VAOs
    this.shadeVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.shadeVao);
    const vbo1 = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo1);
    gl.bufferData(gl.ARRAY_BUFFER, QUAD_VERTS, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);

    this.upscaleVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.upscaleVao);
    const vbo2 = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo2);
    gl.bufferData(gl.ARRAY_BUFFER, PASS2_VERTS, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);

    // Additive FX dynamic VAO
    this.fxVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.fxVao);
    this.fxVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fxVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.fxVertData.byteLength, gl.DYNAMIC_DRAW);
    const stride = FLOATS_PER_VERT * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);

    gl.bindVertexArray(null);

    // 256x3 RGBA8 palette texture
    this.paletteTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const palData = buildPaletteTextureData();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 3, 0, gl.RGBA, gl.UNSIGNED_BYTE, palData);

    // Cell grid texture + shaded intermediate FBO texture
    this.cellTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.cellTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.fboTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.fbo = gl.createFramebuffer()!;
    this.allocateGridTextures(gridW, gridH);
  }

  /**
   * Some laptops hand out a WebGL2 context that then draws nothing. Draw a small empty world
   * and read it back: it must come out in the night-blue of open air.
   */
  public selfTest(): boolean {
    const gl = this.gl;
    const size = 8;
    this.allocateGridTextures(size, size);
    this.uploadCellRows(new Uint8Array(size * size * 4), 0, size);
    const none = { particles: [], flashes: [], tracers: [], arcs: [], lasers: [] } as unknown as EffectsSystem;
    this.render(size, size, 'normal', 0, none, { arcs: [], tracers: [] } as unknown as ElectronicsSolver, undefined, false);
    const px = new Uint8Array(4);
    gl.readPixels(size / 2, size / 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    // the real grid is sized afresh afterwards
    this.gridW = 0;
    this.gridH = 0;
    return !gl.isContextLost() && gl.getError() === gl.NO_ERROR && px[2] > px[0] + 15 && px[2] > 40 && px[2] < 150;
  }

  public allocateGridTextures(w: number, h: number): void {
    if (this.gridW === w && this.gridH === h) return;
    const gl = this.gl;
    this.gridW = w;
    this.gridH = h;

    gl.bindTexture(gl.TEXTURE_2D, this.cellTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fboTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Uploads a contiguous dirty row span [startY .. startY + rowCount) using zero-allocation texSubImage2D offset. */
  public uploadCellRows(packedCells: Uint8Array, startY: number, rowCount: number): void {
    if (rowCount <= 0) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.cellTex);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      startY,
      this.gridW,
      rowCount,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      packedCells,
      startY * this.gridW * 4
    );
  }

  public uploadPalette(palData: Uint8Array): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 3, gl.RGBA, gl.UNSIGNED_BYTE, palData);
  }

  public render(
    canvasW: number,
    canvasH: number,
    mode: ShaderRenderMode,
    tickCount: number,
    effects: EffectsSystem,
    electronics: ElectronicsSolver,
    scene?: Scene,
    withEffects = true
  ): void {
    const gl = this.gl;
    const w = this.gridW;
    const h = this.gridH;
    if (w <= 0 || h <= 0 || canvasW <= 0 || canvasH <= 0) return;

    const modeInt = mode === 'normal' ? 0 : mode === 'infrared' ? 1 : mode === 'circuit' ? 2 : 3;

    // Pass 1: Grid shader -> gridFbo (w x h)
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.shadeProg);
    gl.bindVertexArray(this.shadeVao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.cellTex);
    gl.uniform1i(this.uShadeCellTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
    gl.uniform1i(this.uShadePaletteTex, 1);

    gl.uniform2f(this.uShadeGridSize, w, h);
    gl.uniform1i(this.uShadeMode, modeInt);
    gl.uniform1f(this.uShadeTime, tickCount / 60);
    gl.uniform1f(this.uShadeTick, tickCount);
    gl.uniform1f(this.uShadeLumaVar, RENDER_LUMA_VARIANCE);
    gl.uniform1f(this.uShadeEdgeHi, RENDER_EDGE_HIGHLIGHT);
    gl.uniform1f(this.uShadeEdgeSh, RENDER_EDGE_SHADOW);
    gl.uniform1f(this.uShadeLiqSurf, RENDER_LIQUID_SURFACE_BOOST);
    gl.uniform1f(this.uShadeBleed, RENDER_HEAT_BLEED_STRENGTH);
    gl.uniform1f(this.uShadeGasDrift, RENDER_GAS_DRIFT_SPEED);
    gl.uniform1f(this.uShadeScene, scene ? 1 : 0);
    const [cx0, cy0, cx1, cy1] = scene?.cave ?? [0, 0, -1, -1];
    gl.uniform4f(this.uShadeCave, cx0, cy0, cx1, cy1);

    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Pass 2: Sharp integer-nearest / pixel-AA upscale -> Screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvasW, canvasH);
    gl.useProgram(this.upscaleProg);
    gl.bindVertexArray(this.upscaleVao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.uniform1i(this.uUpShadedTex, 0);
    gl.uniform2f(this.uUpGridSize, w, h);
    gl.uniform2f(this.uUpCanvasSize, canvasW, canvasH);

    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Pass 3: Additive particle & energy overlays (sparks, embers, lightning, laser, explosion flash, tracers)
    const vertCount = withEffects ? this.buildAdditiveFxVerts(effects, electronics) : 0;
    if (vertCount > 0) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(this.fxProg);
      gl.bindVertexArray(this.fxVao);
      gl.uniform2f(this.uFxGridSize, w, h);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.fxVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.fxVertData, 0, vertCount * FLOATS_PER_VERT);
      gl.drawArrays(gl.TRIANGLES, 0, vertCount);
      gl.disable(gl.BLEND);
    }

    gl.bindVertexArray(null);
  }

  private pushQuad(
    vertCursor: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x3: number,
    y3: number,
    uMin: number,
    vMin: number,
    uMax: number,
    vMax: number,
    r: number,
    g: number,
    b: number,
    a: number
  ): number {
    const d = this.fxVertData;
    let o = vertCursor * FLOATS_PER_VERT;
    // Tri 1: 0, 1, 2
    d[o++] = x0; d[o++] = y0; d[o++] = uMin; d[o++] = vMin; d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a;
    d[o++] = x1; d[o++] = y1; d[o++] = uMax; d[o++] = vMin; d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a;
    d[o++] = x2; d[o++] = y2; d[o++] = uMax; d[o++] = vMax; d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a;
    // Tri 2: 0, 2, 3
    d[o++] = x0; d[o++] = y0; d[o++] = uMin; d[o++] = vMin; d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a;
    d[o++] = x2; d[o++] = y2; d[o++] = uMax; d[o++] = vMax; d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a;
    d[o++] = x3; d[o++] = y3; d[o++] = uMin; d[o++] = vMax; d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a;
    return vertCursor + 6;
  }

  private pushSegmentQuad(
    vertCursor: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    halfWidth: number,
    r: number,
    g: number,
    b: number,
    a: number
  ): number {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) return vertCursor;
    const nx = (-dy / len) * halfWidth;
    const ny = (dx / len) * halfWidth;
    // Across segment width u in [-1, 1], along segment v = 0 so falloff fades perpendicularly
    return this.pushQuad(
      vertCursor,
      x1 - nx, y1 - ny,
      x1 + nx, y1 + ny,
      x2 + nx, y2 + ny,
      x2 - nx, y2 - ny,
      -1, 0, 1, 0,
      r, g, b, a
    );
  }

  private buildAdditiveFxVerts(effects: EffectsSystem, electronics: ElectronicsSolver): number {
    let verts = 0;
    const maxVerts = MAX_FX_QUADS * VERTS_PER_QUAD;

    // 1. Explosion flashes (warm expanding halo)
    for (let i = 0; i < effects.flashCount && verts + 6 <= maxVerts; i++) {
      const t = 1 - effects.flashLife[i] / effects.flashMaxLife[i];
      const rad = effects.flashMaxRadius[i] * (0.35 + 0.65 * Math.sqrt(t));
      const a = (1 - t) * (1 - t) * 0.9;
      const cx = effects.flashX[i];
      const cy = effects.flashY[i];
      verts = this.pushQuad(
        verts,
        cx - rad, cy - rad,
        cx + rad, cy - rad,
        cx + rad, cy + rad,
        cx - rad, cy + rad,
        -1, -1, 1, 1,
        effects.flashR[i], effects.flashG[i], effects.flashB[i], a
      );
    }

    // 2. Embers (soft drifting glowing motes)
    for (let i = 0; i < effects.emberCount && verts + 6 <= maxVerts; i++) {
      const a = (effects.emberLife[i] / effects.emberMaxLife[i]) * 0.85;
      const cx = effects.emberX[i];
      const cy = effects.emberY[i];
      const rad = 1.25;
      verts = this.pushQuad(
        verts,
        cx - rad, cy - rad,
        cx + rad, cy - rad,
        cx + rad, cy + rad,
        cx - rad, cy + rad,
        -1, -1, 1, 1,
        effects.emberR[i], effects.emberG[i], effects.emberB[i], a
      );
    }

    // 3. Sparks (velocity-aligned streaks)
    for (let i = 0; i < effects.sparkCount && verts + 6 <= maxVerts; i++) {
      const a = effects.sparkLife[i] / effects.sparkMaxLife[i];
      const x2 = effects.sparkX[i];
      const y2 = effects.sparkY[i];
      const x1 = x2 - effects.sparkVx[i] * 1.8;
      const y1 = y2 - effects.sparkVy[i] * 1.8;
      verts = this.pushSegmentQuad(
        verts,
        x1, y1, x2, y2,
        0.55,
        effects.sparkR[i], effects.sparkG[i], effects.sparkB[i], a
      );
    }

    // 4. Tracers
    for (let i = 0; i < effects.tracerCount && verts + 6 <= maxVerts; i++) {
      const a = Math.min(1, effects.tracerLife[i] / effects.tracerMaxLife[i]) * (effects.tracerW[i] > 0.75 ? 0.5 : 0.9);
      verts = this.pushSegmentQuad(
        verts,
        effects.tracerX1[i], effects.tracerY1[i],
        effects.tracerX2[i], effects.tracerY2[i],
        effects.tracerW[i],
        effects.tracerR[i], effects.tracerG[i], effects.tracerB[i], a
      );
    }

    // 5. Laser rays (outer bloom + hot core)
    const rays = electronics.laserRays;
    for (let i = 0; i < rays.length && verts + 12 <= maxVerts; i++) {
      const ray = rays[i];
      verts = this.pushSegmentQuad(verts, ray.x1, ray.y1, ray.x2, ray.y2, 1.8, 1.0, 0.16, 0.34, 0.55);
      verts = this.pushSegmentQuad(verts, ray.x1, ray.y1, ray.x2, ray.y2, 0.55, 1.0, 0.85, 0.88, 0.95);
    }

    // 6. Lightning / Tesla arcs (cyan bloom + white-hot core)
    const arcs = electronics.teslaArcs;
    for (let i = 0; i < arcs.length; i++) {
      const pts = arcs[i].pts;
      for (let k = 0; k < pts.length - 1 && verts + 12 <= maxVerts; k++) {
        const p1 = pts[k];
        const p2 = pts[k + 1];
        verts = this.pushSegmentQuad(verts, p1[0], p1[1], p2[0], p2[1], 1.6, 0.36, 0.78, 1.0, 0.55);
        verts = this.pushSegmentQuad(verts, p1[0], p1[1], p2[0], p2[1], 0.5, 0.92, 0.98, 1.0, 0.95);
      }
    }

    return verts;
  }

  public dispose(): void {
    const gl = this.gl;
    gl.deleteTexture(this.cellTex);
    gl.deleteTexture(this.paletteTex);
    gl.deleteTexture(this.fboTex);
    gl.deleteFramebuffer(this.fbo);
    gl.deleteVertexArray(this.shadeVao);
    gl.deleteVertexArray(this.upscaleVao);
    gl.deleteVertexArray(this.fxVao);
    gl.deleteBuffer(this.fxVbo);
    gl.deleteProgram(this.shadeProg);
    gl.deleteProgram(this.upscaleProg);
    gl.deleteProgram(this.fxProg);
  }
}
