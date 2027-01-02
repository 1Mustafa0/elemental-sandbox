export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED';

export type ViewMode = 'normal' | 'infrared' | 'circuit';

export type WorldSize = 'small' | 'medium' | 'large';

export type MaterialState = 'Solid' | 'Powder' | 'Liquid' | 'Gas' | 'Wave' | 'Entity' | 'Tool';

export type MaterialProperty =
  | 'acid resistant'
  | 'strong'
  | 'conduct heat'
  | 'conduct electricity'
  | 'flammable'
  | 'explosive'
  | 'melt-able'
  | 'freezable'
  | 'plants/edible'
  | 'transparent'
  | 'reflective'
  | 'toxic';

export type ToolboxCategory =
  | 'system'
  | 'solid'
  | 'liquid'
  | 'powder'
  | 'flammable'
  | 'energy'
  | 'plant'
  | 'creature'
  | 'special'
  | 'analogue'
  | 'digital'
  | 'advanced';

export const MAT = {
  EMPTY: 0,
  // Solids & Mechanics
  WALL: 1,
  INDESTRUCTIBLE: 2,
  METAL: 3,
  COPPER: 4,
  GLASS: 5,
  DIAMOND: 6,
  STONE: 7,
  AEROGEL: 8,
  CONCRETE_SOLID: 9,
  CONVEYOR_R: 10,
  CONVEYOR_L: 11,
  FILTER: 12,
  // Liquids & Cryogenics
  WATER: 13,
  ICE: 14,
  SNOW: 15,
  SALT_WATER: 16,
  MERCURY: 17,
  GALLIUM: 18,
  LIQUID_GALLIUM: 19,
  ACID: 20,
  LIQUID_NITROGEN: 21,
  NITROGEN_GAS: 22,
  STEAM: 23,
  PUMP: 24,
  DRAIN: 25,
  // Powders & Minerals
  SAND: 26,
  SALT: 27,
  GRAVEL: 28,
  CONCRETE: 29,
  ASH: 30,
  RUST: 31,
  SILICON: 32,
  URANIUM: 33,
  MOLTEN_GLASS: 34,
  MOLTEN_METAL: 116,
  MOLTEN_COPPER: 117,
  MERCURY_SOLID: 118,
  MERCURY_VAPOR: 119,
  // Flammables, Fuels & Explosives
  WOOD: 35,
  SAWDUST: 36,
  COAL: 37,
  OIL: 38,
  PETROL: 39,
  WAX: 40,
  LIQUID_WAX: 41,
  WICK: 42,
  PARAFFIN: 43,
  FUSE: 44,
  GUNPOWDER: 45,
  C4: 46,
  MAGNESIUM: 47,
  THERMITE: 48,
  PROPANE: 49,
  HYDROGEN: 50,
  FIRE: 51,
  BLUE_FIRE: 52,
  LAVA: 53,
  VOLCANO: 54,
  SMOKE: 55,
  // Plants & Ecology
  SOIL: 56,
  WET_SOIL: 57,
  GRASS: 58,
  VINE: 59,
  BAMBOO: 60,
  TREE: 120,
  WHEAT: 121,
  CLAY: 122,
  COPPER_ORE: 123,
  IRON_ORE: 124,
  FLOWER: 61,
  MOSS: 62,
  SEED: 63,
  ALGAE: 64,
  LOTUS: 65,
  LILYPAD: 66,
  LOTUS_FLOWER: 67,
  TERMITE: 68,
  FROGSPAWN: 69,
  TADPOLE: 70,
  // Special & Exotic
  LIGHTNING: 71,
  MIMIC: 72,
  VIRUS: 73,
  PORTAL_A: 74,
  PORTAL_B: 75,
  TAP: 76,
  RANDOM_TAP: 77,
  NEON: 78,
  NANOBOTS: 79,
  GOL: 80,
  GOO: 81,
  SILK_WEB: 82,
  // Analogue Electronics
  WIRE: 83,
  JUNCTION: 84,
  BATTERY_12V: 85,
  BATTERY_24V: 86,
  SWITCH: 87,
  STEAM_ENGINE: 88,
  RELAY: 89,
  LASER: 90,
  TESLA_COIL: 91,
  HEATING_WIRE: 92,
  DISABLER: 93,
  SLIDING_DOOR: 94,
  // Digital & Advanced Electronics
  BATTERY_5V: 95,
  REGULATOR: 96,
  OSCILLATOR: 97,
  LED: 98,
  LCD: 99,
  GATE_AND: 100,
  GATE_OR: 101,
  GATE_NOT: 102,
  GATE_XOR: 103,
  BUS_WIRE: 104,
  BUS_ENCODER: 105,
  BUS_DECODER: 106,
  RGB_LED: 107,
  SHIFT_LEFT: 108,
  SHIFT_RIGHT: 109,
  D_LATCH: 110,
  ADC: 111,
  REPLICATOR: 112,
  SAMPLE_SCANNER: 113,
  TEMP_SENSOR: 114,
  E_INK: 115,
  // Special tools / Entity spawners (IDs >= 200 are tools or entity spawners)
  TOOL_ERASER: 200,
  TOOL_PROBE: 201,
  TOOL_CHARGE: 202,
  TOOL_TEMP: 203,
  ENT_BALL: 210,
  ENT_CRATE: 211,
  ENT_BOMB: 212,
  ENT_WALKER: 213,
  ENT_FROG: 214,
  ENT_FIREFLY: 215,
  ENT_SPIDER: 216,
  ENT_FISH: 217,
  ENT_CRAB: 218,
} as const;

export type MatId = number;

export interface MaterialDef {
  id: MatId;
  key: string;
  name: string;
  category: ToolboxCategory;
  /** Also listed under the Raw tab: it can be dug up and worked. */
  raw?: boolean;
  state: MaterialState;
  properties: MaterialProperty[];
  color: [number, number, number];
  variance?: number;
  density: number; // higher sinks beneath lower
  conductHeat: number; // 0..1
  conductElec: number; // 0..1
  flammable?: boolean;
  explosive?: boolean;
  acidResistant?: boolean;
  strong?: boolean;
  transparent?: boolean;
  reflective?: boolean;
  toxic?: boolean;
  meltTemp?: number;
  meltInto?: MatId;
  meltChance?: number;
  freezeTemp?: number;
  freezeInto?: MatId;
  freezeChance?: number;
  boilTemp?: number;
  boilInto?: MatId;
  boilChance?: number;
  igniteTemp?: number;
  igniteChance?: number;
  defaultTemp?: number;
  canTap?: boolean;
  hasSeedBadge?: boolean;
  tileBgOverride?: string;
  hiddenInToolbox?: boolean;
  description: string;
}

export interface BodyPoint {
  x: number;
  y: number;
  px: number;
  py: number;
  /** inverse mass */
  w: number;
  /** ground grip 0..1 (higher = more friction) */
  grip: number;
  /** ticks since this point last touched ground-like surface */
  gt?: number;
}

export interface BodyLink {
  a: number;
  b: number;
  min: number;
  max: number;
  /** stiffness 0..1 */
  k: number;
}

export interface BodyState {
  kind: 'human' | 'crate';
  /** closeness to other people by entity id, 0..100 */
  bonds?: Record<number, number>;
  mood?: number;
  /** ticks of sorrow left, and whether this death has been felt already */
  grief?: number;
  mourned?: boolean;
  /** A death this person has taken it on themselves to see to. */
  funeral?: { dead: number; x: number; floor: number; carrying: boolean; dug: number };
  /** Tick at which a visit to a grave ends. */
  until?: number;
  /** On a body: who is carrying it, and whether it has been laid in the ground. */
  carriedBy?: number;
  buried?: boolean;
  /** ticks left showing that a meal was just handed over */
  gave?: number;
  /** the well in hand is the one for the houses */
  fireWell?: boolean;
  /** whether it is winter, and how chilled to the bone they are, 0..100 */
  winter?: boolean;
  /** a storm is overhead, or the summer sun */
  storm?: boolean;
  hot?: boolean;
  cold?: number;
  pts: BodyPoint[];
  links: BodyLink[];
  /** relative to water = 10 (see MAT_DENSITY) */
  density: number;
  health: number;
  alive: boolean;
  groundTimer: number;
  swing: number;
  swingT: number;
  burn: number;
  hop: number;
  submerged: number;
  /** Ticks of breath left, burning, knocked down, fleeing; highest point of the current fall. */
  air?: number;
  onFire?: number;
  stun?: number;
  panic?: number;
  peak?: number;
  /** Walk cycle position and how firmly the standing pose has been regained. */
  gait?: number;
  rise?: number;
  /** Where the hips are when standing upright; bending and lying are measured from here. */
  ax?: number;
  ay?: number;
  /** Daily life: needs, what is being done about them, timber carried and the shelter built. */
  thirst?: number;
  hunger?: number;
  tired?: number;
  goal?: string;
  act?: 'work' | 'sleep' | 'reach' | 'roll' | 'talk' | 'cheer';
  /** Once needs are met: company, usefulness and achievement (0-100), and whom or what with. */
  company?: number;
  worth?: number;
  growth?: number;
  friend?: number;
  hallX?: number;
  hallY?: number;
  /** Know-how with timber and with growing things (0-100), whether it is being passed on, and time spent waiting for a friend. */
  craft?: number;
  green?: number;
  teaching?: boolean;
  waited?: number;
  to?: number;
  best?: number;
  stuck?: number;
  avoid?: number;
  avoidT?: number;
  wood?: number;
  home?: number;
  homeY?: number;
  built?: number;
  /** Swimming: where the neck is, the way out, and strength left. */
  swim?: { x: number; y: number; top: number; side: number; x1: number; y0: number; t: number; far: number };
  climb?: number;
  stamina?: number;
  resting?: boolean;
  /** Heading across the water on purpose (-1 or 1). */
  cross?: number;
  /** In trouble in the water, and being given a hand from the bank. */
  help?: boolean;
  helped?: number;
  /** Feeling the cold, and rolling on the ground to put a fire out. */
  chilled?: boolean;
  /** Stone carried for building. */
  stone?: number;
  /** Out of sight inside their own house. */
  indoors?: boolean;
  /** Life in the community (humanCivic.ts). */
  age?: number;
  young?: boolean;
  family?: number;
  spouse?: number;
  trait?: string;
  dream?: string;
  dreamDone?: boolean;
  chief?: boolean;
  /** Material being carried home from a seam. */
  haul?: { kind: string; n: number };
  /** cells cut in a gallery so far this trip */
  load?: Partial<Record<string, number>>;
  /** The village's metal: 1 copper, 2 iron. */
  metal?: number;
  /** Tends the sick. */
  healer?: boolean;
  /** A gatherer who has taken up the mine. */
  miner?: boolean;
  /** Cut grain in the arms, on its way to the mill. */
  sheaf?: number;
  /** What the mending in hand is: wreckage carried off, or earth for a hole. */
  mending?: 'clear' | 'fill';
  /** Someone else's house that a builder is seeing to: its left post and floor row. */
  fix?: [number, number];
  /** Ticks until the child she is carrying is born. */
  expecting?: number;
  /** Died of nothing but their years. */
  oldAge?: boolean;
  /** The haul was cut in the mine, and goes to the pile at its mouth. */
  mined?: boolean;
  /** A porter's mixed load from the mine to the store. */
  cargo?: Partial<Record<string, number>>;
  /** Pushes a handcart: the village knows the wheel. */
  cart?: boolean;
  /** Off to fetch timber for the mine's rails. */
  supplying?: boolean;
  /** draughts left in the water skin and meals packed, both filled at home in the morning */
  flask?: number;
  lunch?: number;
  /** ticks left showing that they are drinking or eating on the job */
  sip?: number;
  /** slept under their own roof and has not yet left it for the day */
  abed?: boolean;
  /** carrying a pail of water home */
  pail?: boolean;
  /** Ticks before a spider can bite again. */
  bitten?: number;
  /** A blow at a pest or a catch, about to land. */
  strike?: 'swat' | 'catch';
  /** Ticks spent so far watching a creature. */
  watched?: number;
  /** Ticks with no job in hand. */
  idle?: number;
  /** What the last mouthful was, for the icon. */
  drank?: boolean;
  /** Salt, ash or oil being carried to the store. */
  sack?: { kind: 'salt' | 'ash' | 'oil'; n: number };
  /** ticks spent stuck in a pit or out in deep water */
  plight?: number;
  /** the rope meant for them: where it is pegged, who holds it, and how far up they are */
  rope?: { edge: number; top: number; side: 1 | -1; x0: number; y0: number; by?: number; p?: number };
  /** whose rope they are running to hold */
  saving?: number;
  /** a gatherer's own line of work */
  speciality?: import('../engine/worksites').Craft;
  /** Ticks left standing still for the healer. */
  treated?: number;
  /** Bouts of searching done at the rock face. */
  prospect?: number;
  /** Already noted as being in danger. */
  imperilled?: boolean;
  /** The raw material they set out to dig. */
  seeking?: string;
  /** Has thought of something themselves. */
  thought?: boolean;
  roofNoted?: boolean;
  deathNoted?: boolean;
  /** Children: size below 1 while growing, and whom they stay with. */
  size?: number;
  parent?: number;
  birthWait?: number;
  /** Village emergency: where it is, whether it is a fire, and water carried against it. */
  alarm?: number;
  alarmY?: number;
  alarmFire?: boolean;
  bucket?: number;
  /** What is in the bucket is earth, not water. */
  earth?: boolean;
  /** Tools owned: 0 none, 1 wooden, 2 stone. */
  axe?: number;
  hoe?: number;
  shovel?: number;
  pick?: number;
  /** The tool being worked on, and whether the current trip is for stone. */
  making?: 'axe' | 'hoe' | 'shovel' | 'pick';
  quarry?: boolean;
  /** Night has fallen; their trade; meals carried; a gap they mean to bridge. */
  night?: boolean;
  job?: 'builder' | 'farmer' | 'firefighter' | 'gatherer';
  food?: number;
  /** Time spent in each trade, and whether the player chose their job for them. */
  xp?: Partial<Record<'builder' | 'farmer' | 'firefighter' | 'gatherer', number>>;
  pinned?: boolean;
  gap?: { from: number; to: number; y: number };
  /** Inventions this person knows (bit flags), and the thinking that leads to them. */
  knows?: number;
  idea?: number;
  ponder?: number;
  sawFire?: boolean;
  /** A well this person is building or has built. */
  wellX?: number;
  wellY?: number;
  wellRows?: number;
  rolling?: boolean;
}

export interface Entity {
  id: number;
  kind: 'ball' | 'crate' | 'bomb' | 'walker' | 'frog' | 'firefly' | 'spider' | 'fish' | 'crab';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  timer: number;
  dir: number;
  glow: number;
  held?: boolean;
  body?: BodyState;
}

export interface SaveSlot {
  id: string;
  name: string;
  savedAt: string;
  width: number;
  height: number;
  typeB64: string;
  tempB64: string;
  lifeB64: string;
  busB64: string;
  tapMatB64: string;
  /** Leaf/petal/stem marks of shaped plants; absent in older saves. */
  partB64?: string;
  scene?: Scene;
  /** The village store and bridge planks; absent in older saves. */
  weather?: 'auto' | 'clear' | 'rain' | 'storm' | 'winter';
  store?: { wood: number; stone: number; food: number; grain?: number; field?: { x: number; floor: number; wide: number }; mill?: { x: number; floor: number; rows: number }; chief?: number; log?: Array<{ day: number; text: string }>; vacant?: Array<{ x: number; floor: number }>; ideas?: number; marks?: { field?: boolean; mill?: boolean; fire?: boolean; season?: string } };
  entities: Entity[];
}

export interface SandboxSettings {
  worldSize: WorldSize;
  brushSize: number;
  ambientTemp: number;
  rotationEnabled: boolean;
  gravityAngle: number; // degrees, 0 = down
  muted: boolean;
}

/** Text drawn over the world by a preset (explanations, live readouts). Coordinates are grid cells. */
export interface PresetLabel {
  x: number;
  y: number;
  text: string;
  /** text height in grid cells */
  size?: number;
  color?: string;
  /** live number: bits read from switches (on/off) or LEDs (lit), summed as binary, shown after `text` */
  bits?: { cells: [number, number][]; kind: 'switch' | 'led' };
}

/** Optional extras returned by a preset: overlay labels and the area the camera should zoom to. */
/** Painted scenery behind the world: hills, and the dark inside a mine (x0, y0, x1, y1). */
export interface Scene {
  cave: [number, number, number, number];
}

export interface PresetView {
  scene?: Scene;
  /** Ground set aside for the windmill and its field. */
  plan?: { mill: { x: number; floor: number; rows: number }; field: { x: number; floor: number; wide: number } };
  labels?: PresetLabel[];
  focus?: { x: number; y: number; w: number; h: number };
}
