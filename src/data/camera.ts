/**
 * How many screens wide the map is drawn. A long, low map keeps its cell size and is panned. On a
 * screen wider than it is tall the cells are kept square, so nothing comes out stretched: the map
 * is then panned if it is wider than the screen, or stands in the middle if it is narrower.
 */
export const spanOf = (world: { width: number; height: number }, view?: { width: number; height: number }): number => {
  const span = world.height <= 160 && world.width > 240 ? world.width / 240 : 1;
  if (!view?.width || !view.height) return span;
  const square = (world.width * view.height) / (world.height * view.width);
  // only where the old way would have drawn the cells wider than they are tall
  return square < span ? square : span;
};
