import { WorldSize } from '../types/sandbox';

// ======================== FIXED TIMESTEP ========================
/** Target physics & cellular automata update rate in Hz. */
export const FIXED_HZ = 60;
/** Fixed timestep duration in milliseconds (16.6667 ms). */
export const FIXED_DT_MS = 1000 / FIXED_HZ;
/** Maximum fixed simulation steps executed in a single animation frame to prevent spiral of death. */
export const MAX_STEPS_PER_FRAME = 4;
/** Simulation time allowed in one frame before the rest is dropped. */
export const STEP_BUDGET_MS = 10;
/** Maximum frame delta clamped before feeding the accumulator (prevents huge catch-up after tab switch). */
export const MAX_FRAME_DELTA_MS = 100;

// ======================== WORLD DIMENSIONS ========================
export const WORLD_DIMS: Record<WorldSize, { w: number; h: number }> = {
  small: { w: 160, h: 106 },
  medium: { w: 240, h: 160 },
  large: { w: 320, h: 214 },
};

// ======================== DIRTY-CHUNK SYSTEM ========================
/** Chunk edge size in grid cells (32x32 = 1024 cells per chunk). */
export const CHUNK_SIZE = 32;
/** Bit shift for fast division by CHUNK_SIZE (x >> 5). */
export const CHUNK_SHIFT = 5;
/** Bit mask for fast modulo by CHUNK_SIZE (x & 31). */
export const CHUNK_MASK = 31;
/**
 * Number of consecutive idle ticks (no movement, reaction, heat change, or active source)
 * before a 32x32 chunk enters sleep state and is skipped in simulation passes.
 */
export const CHUNK_SLEEP_TICKS = 10;

// ======================== DETERMINISTIC PRNG ========================
/** Default non-zero 32-bit xorshift seed. */
export const DEFAULT_SEED = 0x9e3779b9;

// ======================== QUANTIZED HEAT SCALE (Uint8) ========================
/**
 * Piecewise Uint8 temperature scale (0..255):
 * - q =   0 .. 15  : Cryogenic range -220 C .. -70 C  (step 10 C; q=2 => -200 C, q=15 => -70 C)
 * - q =  16 .. 191 : Linear 1 C range -64 C .. +111 C (T = q - 80; q=16 => -64 C, q=80 => 0 C, q=102 => 22 C, q=180 => 100 C)
 * - q = 192 .. 255 : High-temp range +120 C .. +2640 C (step 40 C; T = 120 + (q - 192) * 40)
 *
 * This preserves exact 1 C precision across -64..111 C (ambient, water/ice/steam, wax, gallium,
 * plants, creatures, and Temp Sensor) while still representing cryogenic nitrogen (-196 C)
 * and ultra-hot reactions (lava 1280 C, steel melt 1450 C, blue fire 1750 C, thermite 2400 C).
 */
export const HEAT_MIN_C = -220;
export const HEAT_MAX_C = 2640;
export const HEAT_CRYO_MAX_Q = 15;
export const HEAT_LINEAR_MIN_Q = 16;
export const HEAT_LINEAR_MAX_Q = 191;
export const HEAT_LINEAR_OFFSET = 80; // q=80 => 0 C, q=16 => -64 C, q=191 => +111 C
export const HEAT_HIGH_MIN_Q = 192;
export const HEAT_HIGH_BASE_C = 120;
export const HEAT_HIGH_STEP_C = 40;

/** Thermal conductivity multiplier used during symmetric 4-neighbor heat exchange. */
export const THERMAL_DIFFUSION_GAIN = 0.08;
/** Minimum conductance below which heat transfer is skipped (e.g. Aerogel edge checks). */
export const THERMAL_MIN_CONDUCT = 0.001;
/**
 * Air thermal conduction coefficient used when cells exchange heat with empty cells
 * or lose heat at the world border. Low relative to metals so heat conducts along bars
 * while still warming/cooling exposed surfaces cleanly.
 */
export const AIR_CONDUCT_HEAT = 0.018;
/** Multiplier on air-scaled heat loss at world borders (x=0, x=w-1, y=0, y=h-1). */
export const THERMAL_BORDER_LOSS_MULT = 1.0;
/** Proportional relaxation rate per tick for non-ambient empty air cells toward ambientTemp. */
export const AIR_AMBIENT_COOL_COEFF = 0.12;

// ======================== PHASE 3 PROBABILISTIC PHASE TRANSITIONS ========================
/** Base per-tick melt probability right at a material's meltTemp. */
export const TRANSITION_BASE_MELT_PROB = 0.08;
/** Base per-tick boil probability right at a material's boilTemp. */
export const TRANSITION_BASE_BOIL_PROB = 0.14;
/** Base per-tick freeze probability right at a material's freezeTemp. */
export const TRANSITION_BASE_FREEZE_PROB = 0.10;
/** Base per-tick ignite probability right at igniteTemp for standard flammables. */
export const TRANSITION_BASE_IGNITE_PROB = 0.20;
/** Base per-tick ignite probability right at igniteTemp for volatile explosives. */
export const TRANSITION_EXPLOSIVE_IGNITE_PROB = 0.55;
/** Excess temperature (C) past transition threshold that doubles base transition probability. */
export const TRANSITION_OVERHEAT_SCALE_C = 45;
/** Minimum temperature (C) where hot solids/liquids begin glowing dark red. */
export const THERMAL_GLOW_START_C = 320;
/** Self-heating and criticality constants for fissile fuels (populated into materialsTable). */
export const URANIUM_SELF_HEAT_C_PER_TICK = 0.03; // decay heat of a lone grain: barely warm;
export const URANIUM_CRITICAL_TEMP_C = 600;
export const URANIUM_CRITICAL_PROB = 0.01;
export const URANIUM_CRITICAL_RADIUS = 7;
export const URANIUM_CRITICAL_HEAT_C = 1600;

// ======================== CELL FLAGS (Uint8) ========================
export const CELL_FLAG_UPDATED = 1 << 0; // Moved or reacted this tick
export const CELL_FLAG_DISABLED = 1 << 1; // Adjacent to a powered Disabler
export const CELL_FLAG_PULSE = 1 << 2; // Manual Charge Probe pulse active
export const CELL_FLAG_ACTIVE = 1 << 3; // Active burning state (magnesium/thermite/fuse/wick/coal)
/** Bits 4..5 store fall acceleration counter (0..3 -> 1..4 cells per tick). */
export const CELL_FLAG_VEL_SHIFT = 4;
export const CELL_FLAG_VEL_MASK = 0x30;
/** Flags preserved across cell swaps (pulse, burning state, and vertical fall counter). */
export const CELL_FLAG_PERSISTENT_MASK = CELL_FLAG_PULSE | CELL_FLAG_ACTIVE | CELL_FLAG_VEL_MASK;

// ======================== PHASE 2 MOTION & KINEMATICS ========================
/** Maximum cells per tick a falling powder or liquid accelerates up to. */
export const MAX_FALL_SPEED = 4;
/** Chance a falling cell increments its fall speed counter each unobstructed falling tick. */
export const FALL_ACCEL_CHANCE = 0.65;
/**
 * Chance a low-stickiness dry powder tumbles one lateral step off a 45-degree 1-cell shoulder
 * onto a 2:1 slope, producing a natural 30-45 degree angle of repose.
 */
export const POWDER_DRY_TUMBLE_CHANCE = 0.42;
/** Chance a stickiness=1 powder (e.g. snow, sawdust) stays on a 1-cell supported ledge. */
export const POWDER_STICK_RESIST_1 = 0.58;
/** Chance a stickiness=2 powder (e.g. wet soil, soil) stays on a 1-cell supported ledge. */
export const POWDER_STICK_RESIST_2 = 0.84;

/** Horizontal dispersion distances (cells per tick) by liquid/gas class. */
export const DISPERSION_WATER = 6;
export const DISPERSION_ACID = 5;
export const DISPERSION_PETROL = 5;
export const DISPERSION_MERCURY = 4;
export const DISPERSION_OIL = 2;
export const DISPERSION_LAVA = 3;
export const DISPERSION_GAS = 3;

/** Bounded BFS size per connected liquid body for hydrostatic equalization (U-tube pressure feel). */
export const PRESSURE_BFS_MAX_CELLS = 4096;
/** Maximum fluid-body BFS probes per tick across distinct disconnected pools. */
export const PRESSURE_MAX_CHECKS_PER_TICK = 24;
/** Maximum surface pairs equalized per connected-fluid BFS probe. */
export const PRESSURE_BATCH_SWAPS = 16;

// ======================== SIMULATION LIMITS & CADENCES ========================
export const GOL_CADENCE_TICKS = 6;
export const MAX_ENTITIES = 90;
export const MAX_LASER_RAYS = 256;
export const MAX_TESLA_ARCS = 128;
export const MAX_ARC_POINTS = 64;
export const EXPLOSION_STRONG_SURVIVE_RATIO = 0.55;
export const EXPLOSION_CLEAR_RATIO = 0.72;
export const GRAVITY_ACCEL_ENTITY = 0.16;
export const ENTITY_MAX_SPEED = 5.0;

// ======================== SPARSE SIDE-STORE DEFAULTS ========================
/** Initial capacity for sparse electronic/tap side-data slots (grows only on placement if exceeded). */
export const INITIAL_SPARSE_CAPACITY = 2048;
/** Minimum voltage threshold considered logic HIGH (3V). */
export const LOGIC_HIGH_VOLT = 3.0;
/** Minimum voltage required to sustain wire BFS propagation. */
export const WIRE_MIN_VOLT = 0.4;
/** Manual charge pulse decay multiplier per tick. */
export const MANUAL_PULSE_DECAY = 0.72;
export const MANUAL_PULSE_CUTOFF = 0.8;

// ======================== PHASE 4 WEBGL2 RENDERING & FX POOLS ========================
/** Fixed pool capacities for zero-allocation additive overlay particle systems. */
export const FX_MAX_SPARKS = 512;
export const FX_MAX_EMBERS = 384;
export const FX_MAX_FLASHES = 32;
export const FX_MAX_TRACERS = 768;

/** Spark & ember kinematics tuned for crisp short-lived glowing trails. */
export const FX_SPARK_GRAVITY = 0.11;
export const FX_SPARK_DRAG = 0.96;
export const FX_EMBER_BUOYANCY = -0.045;
export const FX_EMBER_DRAG = 0.985;

/** Normal-mode shader shading constants (all tuned cleanly in one place). */
export const RENDER_LUMA_VARIANCE = 0.06; // +-6% stable cell-index luminance variation
export const RENDER_EDGE_HIGHLIGHT = 0.20; // Top-left bevel highlight strength
export const RENDER_EDGE_SHADOW = 0.22; // Bottom-right bevel darkening strength
export const RENDER_LIQUID_SURFACE_BOOST = 0.24; // 1-pixel brighter liquid top surface line
export const RENDER_HEAT_BLEED_STRENGTH = 0.36; // Neighbor heat/lava glow bleed intensity
export const RENDER_GAS_DRIFT_SPEED = 0.65; // Slow value-noise drift speed for alpha-blended gases


// ======================== RIGID BODIES (Verlet) ========================
/** Substeps per tick: movement per substep stays under ~1 cell even at max speed. */
export const BODY_SUBSTEPS = 4;
/** Constraint relaxation iterations per substep. */
export const BODY_ITERATIONS = 8;
/** Max travel per substep (cells). Segment tests still guard against tunnelling. */
export const BODY_MAX_STEP = 1.0;
/** Per-substep velocity retention in air / liquid. */
export const BODY_AIR_DAMP = 0.9985;
export const BODY_LIQUID_DAMP = 0.985;
export const BODY_RESTITUTION = 0.05;
/** Friction multiplier on slippery cells (ice). */
export const BODY_ICE_FRICTION_MULT = 0.08;
/** Humanoid dimensions in cells. */
export const HUMAN_STAND_HEIGHT = 5.0;
export const HUMAN_STRIDE = 2.0;
export const HUMAN_SWING_TICKS = 12;
export const HUMAN_WALK_SPEED = 0.3;
export const HUMAN_DENSITY = 8;
export const CRATE_DENSITY = 6;
export const BODY_HEALTH = 100;
/** Health lost per tick per body point (averaged over points). */
export const BODY_DMG_LAVA = 7;
export const BODY_DMG_FIRE = 1.6;
export const BODY_DMG_ACID = 1.2;
export const BODY_DMG_HOT_PER_100C = 0.9;
export const BODY_HOT_START_C = 90;

// Fission: extra heat per tick once enough uranium sits close together (critical mass in a 5x5 window).
export const URANIUM_FISSION_HEAT_C_PER_TICK = 1.4;
export const URANIUM_CRITICAL_MASS_MIN = 10;
export const URANIUM_CRITICAL_MASS_FULL = 22;
