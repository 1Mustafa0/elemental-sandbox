/** How many screens wide the map is drawn: a long, low map keeps its cell size and is panned. */
export const spanOf = (world: { width: number; height: number }): number =>
  world.height <= 160 && world.width > 240 ? world.width / 240 : 1;
