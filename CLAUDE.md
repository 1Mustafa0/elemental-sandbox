# Elemental Sandbox: code map

Read this first. React + Vite + TypeScript falling-sand game with a village of people.

## Commands
- `npm run check`: type check (seconds).
- `npm test`: all engine checks side by side (about 4 min). `npm test -- 7 14` runs some.
- `npm run drawn -- <seed> <ticks>`: headless hand-drawn world, prints the village's progress.
- `npm run build`: production build.

## Where things are (`src/engine`)
| To change | File |
|---|---|
| What a person decides to do (priority order) | `humanDecide.ts`: `decide()` |
| Running the goal in hand | `humanLife.ts`: `liveLife()` |
| Goals: building; digging and hauling; care and crafts | `humanWorkGoals.ts`; `humanMineGoals.ts`; `humanCareGoals.ts` |
| Finding things, walking to them, trees, water | `humanGround.ts` |
| House shape and plots; shared types | `humanHouse.ts`; `humanBasics.ts` |
| Walking and standing; sensing, falling, harm | `humanPose.ts`; `humanMind.ts` |
| Levelling drawn land, ore galleries | `settle.ts` |
| House plots on drawn land, walking to ore | `frontier.ts` |
| The preset mine | `humanDig.ts` |
| Mine cart (iron age) | `mineCart.ts` |
| Fruit picking and fishing | `forage.ts` |
| Weather rules; how it looks | `weather.ts`; `weatherDraw.ts` |
| Night and firelight | `nightDraw.ts` (`addLight`) |
| Technology and ages | `techTree.ts` |
| Village store and saved state | `humanTown.ts` (`Store`, `emptyStore`) |
| Jobs; public buildings | `employment.ts`; `humanWorks.ts` |
| Gatherer crafts, workplaces, hospital; tree farm | `worksites.ts`; `forestry.ts` |
| Farm and mill; train | `humanFarm.ts` (drawing: `farmDraw.ts`); `humanRail.ts` |
| Houses, farm, road, mine drawings | `decor.ts`; public buildings `worksDraw.ts`; people `bodyRender.ts` |
| Materials, physics, chemistry | `materialsTable.ts`, `step.ts`, `reactions.ts` |
| Game loop, brush, save/load, render order | `simulation.ts` |
| Sounds: materials and machines; building and mining (CC0 recordings) | `audio.ts`; `villageAudio.ts`, `soundSamples.ts` (generated, never read) |
| UI | `../App.tsx`, `../components/`; preset maps `../data/` |

## Adding a goal for people
1. Add the name to `Goal` in `humanBasics.ts`.
2. Choose it in `decide()` (`humanDecide.ts`) with `pick(goal, column)`; order there is priority.
3. Handle it in a `human*Goals.ts` file; set `reach` if 4 cells is wrong.
4. Its tool in the hand: `bodyRender.ts`.

## Rules that bite
- People's `y` is the pelvis, 6 cells above the floor.
- `isSettled(store)` is true only for hand-drawn land; presets carry `mine`/`road`.
- Tests build presets without applying `view.plan`.
- New `Store` fields need a default in `emptyStore`.
- Never copy art, names or code from the original game; keep `public/assets/aistudio` out of git and builds.
- Replies to the owner: short, simple Egyptian Arabic.
