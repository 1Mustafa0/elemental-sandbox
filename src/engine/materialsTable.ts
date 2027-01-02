import { MATERIALS_LIST } from '../data/materials';
import { MAT, MatId, MaterialState } from '../types/sandbox';
import {
  AIR_CONDUCT_HEAT,
  DISPERSION_ACID,
  DISPERSION_GAS,
  DISPERSION_LAVA,
  DISPERSION_MERCURY,
  DISPERSION_OIL,
  DISPERSION_PETROL,
  DISPERSION_WATER,
  HEAT_CRYO_MAX_Q,
  HEAT_HIGH_BASE_C,
  HEAT_HIGH_MIN_Q,
  HEAT_HIGH_STEP_C,
  HEAT_LINEAR_MAX_Q,
  HEAT_LINEAR_MIN_Q,
  HEAT_LINEAR_OFFSET,
  HEAT_MAX_C,
  HEAT_MIN_C,
  TRANSITION_BASE_BOIL_PROB,
  TRANSITION_BASE_FREEZE_PROB,
  TRANSITION_BASE_IGNITE_PROB,
  TRANSITION_BASE_MELT_PROB,
  TRANSITION_EXPLOSIVE_IGNITE_PROB,
  URANIUM_CRITICAL_HEAT_C,
  URANIUM_CRITICAL_PROB,
  URANIUM_CRITICAL_RADIUS,
  URANIUM_CRITICAL_TEMP_C,
  URANIUM_SELF_HEAT_C_PER_TICK,
} from './tuning';

export const MAT_TABLE_SIZE = 256;

// Numeric state enum stored in MAT_STATE Uint8Array
export const STATE_EMPTY = 0;
export const STATE_SOLID = 1;
export const STATE_POWDER = 2;
export const STATE_LIQUID = 3;
export const STATE_GAS = 4;
export const STATE_WAVE = 5;
export const STATE_ENTITY = 6;
export const STATE_TOOL = 7;

// Material capability bitflags stored in MAT_FLAGS Uint16Array
export const MFLAG_FLAMMABLE = 1 << 0;
export const MFLAG_EXPLOSIVE = 1 << 1;
export const MFLAG_ACID_RESISTANT = 1 << 2;
export const MFLAG_STRONG = 1 << 3;
export const MFLAG_TRANSPARENT = 1 << 4;
export const MFLAG_REFLECTIVE = 1 << 5;
export const MFLAG_TOXIC = 1 << 6;
export const MFLAG_WIRE_CONDUCTOR = 1 << 7;
export const MFLAG_BUS_NODE = 1 << 8;
export const MFLAG_BUS_PASSABLE = 1 << 9;
export const MFLAG_ELECTRONIC = 1 << 10;
export const MFLAG_MOVABLE_TAP = 1 << 11;
export const MFLAG_DEFINED = 1 << 12;
export const MFLAG_SPECIAL_REACT = 1 << 13;
export const MFLAG_THERMAL_SOURCE = 1 << 14;
export const MFLAG_THERMAL_PHASE = 1 << 15;

// Table-driven ignition behavior modes
export const IGNITE_NONE = 0;
export const IGNITE_FLAME = 1;
export const IGNITE_EMBER = 2;
export const IGNITE_EXPLODE = 3;

// ======================== HEAT QUANTIZATION HELPERS ========================

/** Converts degrees Celsius to quantized Uint8 (0..255) using the documented piecewise scale. */
export function celsiusToHeatQ(tempC: number): number {
  if (tempC <= HEAT_MIN_C) return 0;
  if (tempC >= HEAT_MAX_C) return 255;

  // Linear 1 C region (-64 .. +111 C)
  if (tempC >= -64 && tempC <= 111) {
    return (Math.round(tempC) + HEAT_LINEAR_OFFSET) | 0;
  }

  // Cryogenic region (-220 .. -65 C) -> 0..15 (step 10 C from -220 C)
  if (tempC < -64) {
    const q = Math.round((tempC - HEAT_MIN_C) / 10);
    return q < 0 ? 0 : q > HEAT_CRYO_MAX_Q ? HEAT_CRYO_MAX_Q : q;
  }

  // High-temp region (+112 .. +2640 C) -> 192..255 (base 120 C, step 40 C)
  const q = HEAT_HIGH_MIN_Q + Math.round((tempC - HEAT_HIGH_BASE_C) / HEAT_HIGH_STEP_C);
  return q < HEAT_HIGH_MIN_Q ? HEAT_HIGH_MIN_Q : q > 255 ? 255 : q;
}

/** Precomputed 256-entry LUT mapping quantized Uint8 heat -> Celsius for zero-branch O(1) decoding. */
export const HEAT_Q_TO_C = new Float32Array(256);
for (let q = 0; q < 256; q++) {
  if (q <= HEAT_CRYO_MAX_Q) {
    HEAT_Q_TO_C[q] = HEAT_MIN_C + q * 10;
  } else if (q <= HEAT_LINEAR_MAX_Q) {
    HEAT_Q_TO_C[q] = q - HEAT_LINEAR_OFFSET;
  } else {
    HEAT_Q_TO_C[q] = HEAT_HIGH_BASE_C + (q - HEAT_HIGH_MIN_Q) * HEAT_HIGH_STEP_C;
  }
}

export function heatQToCelsius(q: number): number {
  return HEAT_Q_TO_C[q & 255];
}

// ======================== FLAT TYPED MATERIAL TABLES ========================
/** Whatever is molten: it burns like lava. */
export const isMolten = (id: number): boolean => id === MAT.LAVA || id === MAT.MOLTEN_METAL || id === MAT.MOLTEN_COPPER || id === MAT.MOLTEN_GLASS;
/** Living filth that eats whatever it touches. */
export const isPlague = (id: number): boolean => id === MAT.VIRUS || id === MAT.NANOBOTS || id === MAT.GOO;

export const MAT_STATE = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_DENSITY = new Float32Array(MAT_TABLE_SIZE);
export const MAT_VISCOSITY = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_DISPERSION = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_STICKINESS = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_CONDUCT_HEAT = new Float32Array(MAT_TABLE_SIZE);
/**
 * Relative heat capacity (thermal mass per cell). Water and ice hold a lot of heat, metals
 * very little; air is light so flames warm it quickly. Defaults to 1.
 */
export const MAT_HEAT_CAP = new Float32Array(MAT_TABLE_SIZE).fill(1);
MAT_HEAT_CAP[MAT.WATER] = 3;
MAT_HEAT_CAP[MAT.SALT_WATER] = 2.8;
MAT_HEAT_CAP[MAT.ICE] = 2;
MAT_HEAT_CAP[MAT.SNOW] = 1.2;
MAT_HEAT_CAP[MAT.LIQUID_NITROGEN] = 2;
MAT_HEAT_CAP[MAT.LAVA] = 2.2;
MAT_HEAT_CAP[MAT.MOLTEN_GLASS] = 1.6;
MAT_HEAT_CAP[MAT.MOLTEN_METAL] = 1.2;
MAT_HEAT_CAP[MAT.MOLTEN_COPPER] = 1.2;
MAT_HEAT_CAP[MAT.STONE] = 1.4;
MAT_HEAT_CAP[MAT.CONCRETE_SOLID] = 1.5;
MAT_HEAT_CAP[MAT.METAL] = 0.7;
MAT_HEAT_CAP[MAT.COPPER] = 0.5;
MAT_HEAT_CAP[MAT.MERCURY] = 0.4;
MAT_HEAT_CAP[MAT.MERCURY_SOLID] = 0.4;
MAT_HEAT_CAP[MAT.WOOD] = 1.3;
MAT_HEAT_CAP[MAT.EMPTY] = 0.6;
MAT_HEAT_CAP[MAT.FIRE] = 0.4;
MAT_HEAT_CAP[MAT.BLUE_FIRE] = 0.4;
MAT_HEAT_CAP[MAT.STEAM] = 0.5;
MAT_HEAT_CAP[MAT.SMOKE] = 0.4;
export const MAT_CONDUCT_ELEC = new Float32Array(MAT_TABLE_SIZE);
export const MAT_FLAGS = new Uint16Array(MAT_TABLE_SIZE);
export const MAT_IS_AIR_OR_GAS = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_THERM_HOT_TRIG_Q = new Uint16Array(MAT_TABLE_SIZE);
export const MAT_THERM_COLD_TRIG_Q = new Int16Array(MAT_TABLE_SIZE);

export const MAT_COLOR_R = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_COLOR_G = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_COLOR_B = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_VARIANCE = new Uint8Array(MAT_TABLE_SIZE);

export const MAT_HAS_DEFAULT_TEMP = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_DEFAULT_HEAT_Q = new Uint8Array(MAT_TABLE_SIZE);

export const MAT_HAS_MELT = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_MELT_HEAT_Q = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_MELT_INTO = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_MELT_PROB = new Float32Array(MAT_TABLE_SIZE);

export const MAT_HAS_FREEZE = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_FREEZE_HEAT_Q = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_FREEZE_INTO = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_FREEZE_PROB = new Float32Array(MAT_TABLE_SIZE);

export const MAT_HAS_BOIL = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_BOIL_HEAT_Q = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_BOIL_INTO = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_BOIL_PROB = new Float32Array(MAT_TABLE_SIZE);
export const MAT_BOIL_ALT_INTO = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_BOIL_ALT_PROB = new Float32Array(MAT_TABLE_SIZE);

export const MAT_HAS_IGNITE = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_IGNITE_HEAT_Q = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_IGNITE_PROB = new Float32Array(MAT_TABLE_SIZE);
/** Burn duration in ticks for fuels that burn in place (60 ticks is one second). */
export const SLOW_BURN_LIFE: Record<number, number> = {
  [MAT.WOOD]: 230,
  [MAT.SAWDUST]: 45,
  [MAT.BAMBOO]: 140,
  [MAT.TREE]: 190,
  [MAT.WHEAT]: 45,
  [MAT.GRASS]: 55,
  [MAT.VINE]: 70,
  [MAT.FLOWER]: 45,
  [MAT.MOSS]: 50,
  [MAT.LILYPAD]: 50,
  [MAT.LOTUS_FLOWER]: 45,
  [MAT.SILK_WEB]: 25,
  [MAT.OIL]: 110,
};

export const MAT_IGNITE_MODE = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_IGNITE_INTO = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_IGNITE_HEAT_MIN_Q = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_IGNITE_LIFE = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_EXPLODE_RADIUS = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_EXPLODE_HEAT_C = new Uint16Array(MAT_TABLE_SIZE);

export const MAT_SUSTAIN_HEAT_Q = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_ACTIVE_HEAT_Q = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_SELF_HEAT_RATE = new Float32Array(MAT_TABLE_SIZE);
export const MAT_CRITICAL_HEAT_Q = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_CRITICAL_PROB = new Float32Array(MAT_TABLE_SIZE);
export const MAT_CRITICAL_RADIUS = new Uint8Array(MAT_TABLE_SIZE);
export const MAT_CRITICAL_HEAT_C = new Uint16Array(MAT_TABLE_SIZE);

function stateToNum(state: MaterialState): number {
  switch (state) {
    case 'Solid':
      return STATE_SOLID;
    case 'Powder':
      return STATE_POWDER;
    case 'Liquid':
      return STATE_LIQUID;
    case 'Gas':
      return STATE_GAS;
    case 'Wave':
      return STATE_WAVE;
    case 'Entity':
      return STATE_ENTITY;
    case 'Tool':
      return STATE_TOOL;
  }
}

function isWireConductorId(id: MatId): boolean {
  // Any non-tool, non-entity material whose electrical conductivity is at least 0.3 carries current
  // (steel, copper, mercury, gallium, salt water, acid, silicon, magnesium, molten metals, nanobots, water...)
  if (id < MAT.ENT_BALL && !(id >= MAT.WIRE && id <= MAT.E_INK) && MAT_CONDUCT_ELEC[id] >= 0.3 && id !== MAT.LIGHTNING && id !== MAT.TOOL_CHARGE) return true;
  return (
    id === MAT.WIRE ||
    id === MAT.METAL ||
    id === MAT.COPPER ||
    id === MAT.HEATING_WIRE ||
    id === MAT.SALT_WATER ||
    id === MAT.WATER ||
    id === MAT.MERCURY ||
    id === MAT.LIQUID_GALLIUM ||
    id === MAT.GALLIUM ||
    id === MAT.SWITCH ||
    id === MAT.RELAY ||
    id === MAT.LED ||
    id === MAT.LCD ||
    id === MAT.LASER ||
    id === MAT.TESLA_COIL ||
    id === MAT.DISABLER ||
    id === MAT.SLIDING_DOOR ||
    id === MAT.REGULATOR ||
    id === MAT.ADC ||
    id === MAT.E_INK ||
    id === MAT.BATTERY_5V ||
    id === MAT.BATTERY_12V ||
    id === MAT.BATTERY_24V ||
    id === MAT.OSCILLATOR ||
    id === MAT.STEAM_ENGINE ||
    id === MAT.GATE_AND ||
    id === MAT.GATE_OR ||
    id === MAT.GATE_NOT ||
    id === MAT.GATE_XOR
  );
}

function isBusNodeId(id: MatId): boolean {
  return (
    id === MAT.BUS_WIRE ||
    id === MAT.BUS_ENCODER ||
    id === MAT.BUS_DECODER ||
    id === MAT.RGB_LED ||
    id === MAT.SHIFT_LEFT ||
    id === MAT.SHIFT_RIGHT ||
    id === MAT.D_LATCH ||
    id === MAT.ADC ||
    id === MAT.REPLICATOR ||
    id === MAT.SAMPLE_SCANNER ||
    id === MAT.TEMP_SENSOR ||
    id === MAT.E_INK ||
    id === MAT.GATE_AND ||
    id === MAT.GATE_OR ||
    id === MAT.GATE_NOT ||
    id === MAT.GATE_XOR
  );
}

function isBusPassableId(id: MatId): boolean {
  return id === MAT.BUS_WIRE || id === MAT.BUS_ENCODER || id === MAT.BUS_DECODER;
}

function isSpecialReactionId(id: MatId): boolean {
  return (
    id === MAT.WATER ||
    id === MAT.SALT_WATER ||
    id === MAT.OIL ||
    id === MAT.PETROL ||
    id === MAT.PARAFFIN ||
    id === MAT.LIQUID_WAX ||
    id === MAT.TAP ||
    id === MAT.RANDOM_TAP ||
    id === MAT.VOLCANO ||
    id === MAT.DRAIN ||
    id === MAT.PUMP ||
    id === MAT.CONVEYOR_R ||
    id === MAT.CONVEYOR_L ||
    id === MAT.FILTER ||
    id === MAT.PORTAL_A ||
    id === MAT.PORTAL_B ||
    id === MAT.MIMIC ||
    id === MAT.VIRUS ||
    id === MAT.MAGNESIUM ||
    id === MAT.THERMITE ||
    id === MAT.FUSE ||
    id === MAT.WICK ||
    id === MAT.COAL ||
    id === MAT.CLAY ||
    id === MAT.COPPER_ORE ||
    id === MAT.IRON_ORE ||
    id === MAT.FIRE ||
    id === MAT.BLUE_FIRE ||
    id === MAT.SMOKE ||
    id === MAT.ACID ||
    id === MAT.NANOBOTS ||
    id === MAT.CONCRETE ||
    id === MAT.SALT ||
    id === MAT.METAL ||
    id === MAT.GOO ||
    id === MAT.SOIL ||
    id === MAT.WET_SOIL ||
    id === MAT.SEED ||
    id === MAT.GRASS ||
    id === MAT.BAMBOO ||
    id === MAT.TREE ||
    id === MAT.WHEAT ||
    id === MAT.FLOWER ||
    id === MAT.VINE ||
    id === MAT.MOSS ||
    id === MAT.ALGAE ||
    id === MAT.LOTUS ||
    id === MAT.TERMITE ||
    id === MAT.FROGSPAWN ||
    id === MAT.TADPOLE ||
    SLOW_BURN_LIFE[id] !== undefined
  );
}

// Initialize EMPTY defaults
MAT_STATE[MAT.EMPTY] = STATE_EMPTY;
MAT_CONDUCT_HEAT[MAT.EMPTY] = AIR_CONDUCT_HEAT;
MAT_FLAGS[MAT.EMPTY] = MFLAG_TRANSPARENT | MFLAG_DEFINED;
MAT_IS_AIR_OR_GAS[MAT.EMPTY] = 1;
MAT_THERM_HOT_TRIG_Q.fill(256);
MAT_THERM_COLD_TRIG_Q.fill(-1);
MAT_CRITICAL_HEAT_Q.fill(255);

const HEAT_Q_560C = celsiusToHeatQ(560);
const HEAT_Q_680C = celsiusToHeatQ(680);
const HEAT_Q_1350C = celsiusToHeatQ(1350);
const HEAT_Q_1650C = celsiusToHeatQ(1650);
const HEAT_Q_2250C = celsiusToHeatQ(2250);
const HEAT_Q_2400C = celsiusToHeatQ(2400);

// Populate runtime flat arrays once from src/data/materials.ts
for (const def of MATERIALS_LIST) {
  const id = def.id & 255;
  const st = stateToNum(def.state);
  MAT_STATE[id] = st;
  MAT_DENSITY[id] = def.density;
  MAT_CONDUCT_HEAT[id] = def.conductHeat;
  MAT_CONDUCT_ELEC[id] = def.conductElec;

  // Viscosity & horizontal dispersion rate for liquids and gases
  if (st === STATE_LIQUID) {
    if (id === MAT.LAVA || id === MAT.MOLTEN_GLASS || id === MAT.MOLTEN_METAL || id === MAT.MOLTEN_COPPER) {
      // viscosity 2 lets molten rock level out; its heat-dependent stiffness lives in moveLiquid
      MAT_VISCOSITY[id] = 2;
      MAT_DISPERSION[id] = DISPERSION_LAVA;
    } else if (id === MAT.OIL || id === MAT.LIQUID_WAX) {
      MAT_VISCOSITY[id] = 2;
      MAT_DISPERSION[id] = DISPERSION_OIL;
    } else if (id === MAT.MERCURY || id === MAT.LIQUID_GALLIUM) {
      MAT_VISCOSITY[id] = 1;
      MAT_DISPERSION[id] = DISPERSION_MERCURY;
    } else if (id === MAT.PETROL || id === MAT.PARAFFIN) {
      MAT_VISCOSITY[id] = 1;
      MAT_DISPERSION[id] = DISPERSION_PETROL;
    } else if (id === MAT.ACID) {
      MAT_VISCOSITY[id] = 1;
      MAT_DISPERSION[id] = DISPERSION_ACID;
    } else {
      MAT_VISCOSITY[id] = 1;
      MAT_DISPERSION[id] = DISPERSION_WATER;
    }
  } else if (st === STATE_GAS) {
    MAT_DISPERSION[id] = DISPERSION_GAS;
  }

  // Powder stickiness (0 = dry/free-flowing, 1 = light cling, 2 = damp/clumping)
  if (st === STATE_POWDER) {
    if (id === MAT.WET_SOIL || id === MAT.SOIL || id === MAT.CONCRETE || id === MAT.CLAY) MAT_STICKINESS[id] = 2;
    else if (id === MAT.SAWDUST || id === MAT.SNOW || id === MAT.RUST) MAT_STICKINESS[id] = 1;
    else MAT_STICKINESS[id] = 0;
  }

  let flags = MFLAG_DEFINED;
  if (def.flammable) flags |= MFLAG_FLAMMABLE;
  if (def.explosive) flags |= MFLAG_EXPLOSIVE;
  if (def.acidResistant) flags |= MFLAG_ACID_RESISTANT;
  if (def.strong) flags |= MFLAG_STRONG;
  if (def.transparent) flags |= MFLAG_TRANSPARENT;
  if (def.reflective) flags |= MFLAG_REFLECTIVE;
  if (def.toxic) flags |= MFLAG_TOXIC;
  if (isWireConductorId(id)) flags |= MFLAG_WIRE_CONDUCTOR;
  if (isBusNodeId(id)) flags |= MFLAG_BUS_NODE;
  if (isBusPassableId(id)) flags |= MFLAG_BUS_PASSABLE;
  if (id >= MAT.WIRE && id <= MAT.E_INK) flags |= MFLAG_ELECTRONIC;
  if (st === STATE_POWDER || st === STATE_LIQUID || st === STATE_GAS) flags |= MFLAG_MOVABLE_TAP;
  if (isSpecialReactionId(id)) flags |= MFLAG_SPECIAL_REACT;
  if (st === STATE_GAS) MAT_IS_AIR_OR_GAS[id] = 1;

  // Populate active thermal source & sustain properties in table
  if (id === MAT.URANIUM) {
    flags |= MFLAG_THERMAL_SOURCE;
    MAT_SELF_HEAT_RATE[id] = URANIUM_SELF_HEAT_C_PER_TICK;
    MAT_CRITICAL_HEAT_Q[id] = celsiusToHeatQ(URANIUM_CRITICAL_TEMP_C);
    MAT_CRITICAL_PROB[id] = URANIUM_CRITICAL_PROB;
    MAT_CRITICAL_RADIUS[id] = URANIUM_CRITICAL_RADIUS;
    MAT_CRITICAL_HEAT_C[id] = URANIUM_CRITICAL_HEAT_C;
  } else if (id === MAT.VOLCANO) {
    flags |= MFLAG_THERMAL_SOURCE;
    MAT_SUSTAIN_HEAT_Q[id] = HEAT_Q_1350C;
  } else if (id === MAT.FIRE) {
    flags |= MFLAG_THERMAL_SOURCE;
    MAT_SUSTAIN_HEAT_Q[id] = HEAT_Q_560C;
  } else if (id === MAT.BLUE_FIRE) {
    flags |= MFLAG_THERMAL_SOURCE;
    MAT_SUSTAIN_HEAT_Q[id] = HEAT_Q_1650C;
  } else if (id === MAT.MAGNESIUM) {
    flags |= MFLAG_THERMAL_SOURCE;
    MAT_ACTIVE_HEAT_Q[id] = HEAT_Q_2250C;
  } else if (id === MAT.THERMITE) {
    flags |= MFLAG_THERMAL_SOURCE;
    MAT_ACTIVE_HEAT_Q[id] = HEAT_Q_2400C;
  } else if (id === MAT.HEATING_WIRE) {
    flags |= MFLAG_THERMAL_SOURCE;
  }

  MAT_COLOR_R[id] = def.color[0];
  MAT_COLOR_G[id] = def.color[1];
  MAT_COLOR_B[id] = def.color[2];
  MAT_VARIANCE[id] = def.variance ?? 0;

  let hotTrig = 256;
  let coldTrig = -1;

  if (def.defaultTemp !== undefined) {
    MAT_HAS_DEFAULT_TEMP[id] = 1;
    MAT_DEFAULT_HEAT_Q[id] = celsiusToHeatQ(def.defaultTemp);
  }
  if (def.meltTemp !== undefined && def.meltInto !== undefined) {
    const q = celsiusToHeatQ(def.meltTemp);
    MAT_HAS_MELT[id] = 1;
    MAT_MELT_HEAT_Q[id] = q;
    MAT_MELT_INTO[id] = def.meltInto;
    MAT_MELT_PROB[id] = def.meltChance ?? TRANSITION_BASE_MELT_PROB;
    if (q < hotTrig) hotTrig = q;
    flags |= MFLAG_THERMAL_PHASE;
  }
  if (def.freezeTemp !== undefined && def.freezeInto !== undefined) {
    const q = celsiusToHeatQ(def.freezeTemp);
    MAT_HAS_FREEZE[id] = 1;
    MAT_FREEZE_HEAT_Q[id] = q;
    MAT_FREEZE_INTO[id] = def.freezeInto;
    MAT_FREEZE_PROB[id] = def.freezeChance ?? TRANSITION_BASE_FREEZE_PROB;
    if (q > coldTrig) coldTrig = q;
    flags |= MFLAG_THERMAL_PHASE;
  }
  if (def.boilTemp !== undefined && def.boilInto !== undefined) {
    const q = celsiusToHeatQ(def.boilTemp);
    MAT_HAS_BOIL[id] = 1;
    MAT_BOIL_HEAT_Q[id] = q;
    MAT_BOIL_INTO[id] = def.boilInto;
    MAT_BOIL_PROB[id] = def.boilChance ?? TRANSITION_BASE_BOIL_PROB;
    if (id === MAT.SALT_WATER) {
      MAT_BOIL_ALT_INTO[id] = MAT.SALT;
      MAT_BOIL_ALT_PROB[id] = 0.2;
    }
    if (q < hotTrig) hotTrig = q;
    flags |= MFLAG_THERMAL_PHASE;
  }
  if (def.igniteTemp !== undefined) {
    const q = celsiusToHeatQ(def.igniteTemp);
    MAT_HAS_IGNITE[id] = 1;
    MAT_IGNITE_HEAT_Q[id] = q;
    if (id === MAT.C4) {
      MAT_IGNITE_MODE[id] = IGNITE_EXPLODE;
      MAT_EXPLODE_RADIUS[id] = 16;
      MAT_EXPLODE_HEAT_C[id] = 1800;
      MAT_IGNITE_PROB[id] = def.igniteChance ?? TRANSITION_EXPLOSIVE_IGNITE_PROB;
    } else if (id === MAT.GUNPOWDER || id === MAT.HYDROGEN || id === MAT.PROPANE) {
      MAT_IGNITE_MODE[id] = IGNITE_EXPLODE;
      MAT_EXPLODE_RADIUS[id] = id === MAT.GUNPOWDER ? 6 : 8;
      MAT_EXPLODE_HEAT_C[id] = 1200;
      MAT_IGNITE_PROB[id] = def.igniteChance ?? TRANSITION_EXPLOSIVE_IGNITE_PROB;
    } else if (
      id === MAT.MAGNESIUM ||
      id === MAT.THERMITE ||
      id === MAT.WICK ||
      id === MAT.FUSE ||
      id === MAT.COAL
    ) {
      MAT_IGNITE_MODE[id] = IGNITE_EMBER;
      MAT_IGNITE_LIFE[id] =
        id === MAT.COAL || id === MAT.WICK ? 255 : id === MAT.THERMITE ? 110 : 85;
      MAT_IGNITE_PROB[id] = def.igniteChance ?? TRANSITION_BASE_IGNITE_PROB;
    } else if (def.flammable && SLOW_BURN_LIFE[id] !== undefined) {
      // Solid and powder fuels burn in place for a while, heating their surroundings
      MAT_IGNITE_MODE[id] = IGNITE_EMBER;
      MAT_IGNITE_LIFE[id] = SLOW_BURN_LIFE[id];
      MAT_IGNITE_PROB[id] = def.igniteChance ?? TRANSITION_BASE_IGNITE_PROB;
    } else if (def.flammable) {
      MAT_IGNITE_MODE[id] = IGNITE_FLAME;
      MAT_IGNITE_INTO[id] = id === MAT.PETROL ? MAT.BLUE_FIRE : MAT.FIRE;
      MAT_IGNITE_HEAT_MIN_Q[id] = HEAT_Q_680C;
      MAT_IGNITE_PROB[id] = def.igniteChance ?? TRANSITION_BASE_IGNITE_PROB;
    }
    if (q < hotTrig) hotTrig = q;
    flags |= MFLAG_THERMAL_PHASE;
  }

  MAT_FLAGS[id] = flags;
  MAT_THERM_HOT_TRIG_Q[id] = hotTrig;
  MAT_THERM_COLD_TRIG_Q[id] = coldTrig;
}

export const MOVABLE_RANDOM_POOL = new Uint8Array([
  MAT.SAND,
  MAT.WATER,
  MAT.OIL,
  MAT.SALT,
  MAT.GRAVEL,
  MAT.SAWDUST,
  MAT.GUNPOWDER,
  MAT.SNOW,
  MAT.ACID,
  MAT.LAVA,
  MAT.SEED,
  MAT.MERCURY,
  MAT.PETROL,
  MAT.NEON,
]);

/**
 * Builds the 256x3 RGBA8 palette texture for the WebGL2 renderer:
 * - Row 0 (y = 0): base color (R, G, B) + translucency alpha (A)
 * - Row 1 (y = 1): render properties (R = luma variance scale, G = bevel strength, B = base emissive, A = state class)
 * - Row 2 (y = 2): material flags low/high bytes (R, G), dynamic render tag (B), thermal conductivity hint (A)
 */
export function buildPaletteTextureData(): Uint8Array {
  const tex = new Uint8Array(256 * 3 * 4);
  const row1Off = 256 * 4;
  const row2Off = 512 * 4;

  for (let id = 0; id < MAT_TABLE_SIZE; id++) {
    const p0 = id * 4;
    const p1 = row1Off + id * 4;
    const p2 = row2Off + id * 4;

    if (id === MAT.EMPTY || (MAT_FLAGS[id] & MFLAG_DEFINED) === 0) {
      tex[p0] = 0;
      tex[p0 + 1] = 0;
      tex[p0 + 2] = 0;
      tex[p0 + 3] = 0;
      continue;
    }

    const st = MAT_STATE[id];
    const flags = MAT_FLAGS[id];

    // Row 0: base color + alpha
    tex[p0] = MAT_COLOR_R[id];
    tex[p0 + 1] = MAT_COLOR_G[id];
    tex[p0 + 2] = MAT_COLOR_B[id];

    let alpha = 255;
    if (st === STATE_GAS) {
      if (id === MAT.STEAM) alpha = 132;
      else if (id === MAT.SMOKE) alpha = 178;
      else if (id === MAT.NEON || id === MAT.NITROGEN_GAS) alpha = 156;
      else alpha = 148;
    } else if (id === MAT.WATER || id === MAT.SALT_WATER) {
      alpha = 222;
    } else if (id === MAT.ACID || id === MAT.PETROL) {
      alpha = 228;
    } else if (id === MAT.OIL) {
      alpha = 240;
    } else if (id === MAT.GLASS) {
      alpha = 186;
    } else if (id === MAT.ICE) {
      alpha = 232;
    } else if (id === MAT.AEROGEL) {
      alpha = 198;
    } else if (id === MAT.SILK_WEB) {
      alpha = 190;
    }
    tex[p0 + 3] = alpha;

    // Row 1: R=luma variance, G=bevel strength, B=base emissive, A=state class
    const rawVar = MAT_VARIANCE[id];
    tex[p1] = Math.min(255, Math.round(rawVar * 8));

    let bevel = 0;
    if (st === STATE_SOLID) {
      if ((flags & MFLAG_STRONG) !== 0 || id === MAT.METAL || id === MAT.COPPER || id === MAT.DIAMOND) {
        bevel = 240;
      } else if ((flags & MFLAG_ELECTRONIC) !== 0) {
        bevel = 195;
      } else if (id === MAT.SILK_WEB || id === MAT.VINE || id === MAT.MOSS) {
        bevel = 95;
      } else {
        bevel = 200;
      }
    } else if (st === STATE_POWDER) {
      bevel = 105;
    } else if (st === STATE_LIQUID) {
      bevel = 36;
    }
    tex[p1 + 1] = bevel;

    let emissive = 0;
    if (id === MAT.FIRE || id === MAT.BLUE_FIRE) emissive = 255;
    else if (id === MAT.LAVA) emissive = 225;
    else if (id === MAT.PORTAL_A || id === MAT.PORTAL_B) emissive = 165;
    else if (id === MAT.URANIUM) emissive = 95;
    tex[p1 + 2] = emissive;
    tex[p1 + 3] = st;

    // Row 2: R=flags low, G=flags high, B=special render tag, A=thermal conductivity hint
    tex[p2] = flags & 0xff;
    tex[p2 + 1] = (flags >> 8) & 0xff;

    let tag = 0;
    if (id === MAT.FIRE) tag = 1;
    else if (id === MAT.BLUE_FIRE) tag = 2;
    else if (id === MAT.NEON) tag = 3;
    else if (id === MAT.NITROGEN_GAS) tag = 4;
    else if (id === MAT.LED) tag = 5;
    else if (id === MAT.LCD) tag = 6;
    else if (id === MAT.RGB_LED) tag = 7;
    else if (id === MAT.E_INK) tag = 8;
    else if (id === MAT.SWITCH) tag = 9;
    else if (id === MAT.SLIDING_DOOR) tag = 10;
    else if (id === MAT.WIRE) tag = 11;
    else if (id === MAT.HEATING_WIRE) tag = 12;
    else if (id === MAT.BUS_WIRE) tag = 13;
    else if (id === MAT.PORTAL_A || id === MAT.PORTAL_B) tag = 14;
    else if (id === MAT.LAVA) tag = 15;
    else if (id === MAT.DIAMOND) tag = 16;
    tex[p2 + 2] = tag;
    tex[p2 + 3] = Math.min(255, Math.round(Math.min(1, MAT_CONDUCT_HEAT[id]) * 255));
  }

  return tex;
}

