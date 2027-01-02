/** Choosing what to do next. The order of the checks is the order of priority. */
import { nearest } from './wildlife';
import { isLoose } from './loose';
import { pumped } from './waterworks';
import { CYCLE, dayLength } from './dayTicks';
import { jarOf } from './household';
import { BodyState, Entity, MAT } from '../types/sandbox';
import { COST, nextTool, woodLoad } from './humanTools';
import { DOOR_X, EAVE, HOUSE_COST, WIDE, beside, brokenRow, brush, buildingPlot, garden, homesOf, houseJob, houseRow, material, neighbourDoor, ownerOf, timberWallRow, wellNear } from './humanHouse';
import { FIREBREAK, TOOLS, WELL, WELL_ROWS } from './humanInvent';
import { type Goal } from './humanBasics';
import { Grid } from './grid';
import { ORES, ROPE, SIGHT, WATER_RUN, canWalk, fellTree, fleeFrom, floorOf, isDrink, isEarth, isFood, isRock, isStone, isTimber, open, seek, takeLogs } from './humanGround';
import { PART } from './plantShape';
import { RAWS, type Raw, built as builtWork, foodRoom, has, isSeam, nextTech, openSteps, short } from './techTree';
import { STORE_LIMIT, Store, nextPlank, storeOf } from './humanTown';
import { type Span, boreFor, boreStand, gradeColumn, inBore, isSettled, ponds } from './settle';
import { hallDone, choosePurpose, isPurpose } from './humanPurpose';
import { CART_COST, canRig, cartReady, railSite, cartStand } from './mineCart';
import { face, inMine, incline, mineHead, piled, porterLoad, openVein } from './humanDig';
import { farmWork, millDone } from './humanFarm';
import { fishBank, fishable, fruitTree } from './forage';
import { grown, heightAt, wildTree } from './forestry';
import { foot, isWild, levelPlot } from './frontier';
import { mendJob } from './humanCollapse';
import { onWork, wantsWork } from './humanWorks';
import { hospitalDoor, takesOn, workPost } from './worksites';
import { patientOf } from './humanSurvival';

/** Choose what to do next, by what matters most. */
export function decide(grid: Grid, ent: Entity, b: BodyState, x: number, y: number, people: Entity[]): void {
  const skip = b.avoid;
  const pick = (goal: Goal, to: number): boolean => {
    if (to < 0) return false;
    if (b.goal !== goal || b.to === undefined || Math.abs(b.to - to) > 8) {
      b.best = undefined;
      b.stuck = 0;
    }
    b.goal = goal;
    b.to = to;
    return true;
  };
  // fruit off a tree, or else fish from a pond
  const gather = (): boolean => {
    if (pick('fish', fishBank(grid, people, x, (to) => canWalk(grid, x, to, y)))) return true;
    if (pick('forage', fruitTree(grid, x, (to) => canWalk(grid, x, to, y)))) return true;
    const water = seek(grid, x, y, skip, isDrink);
    return water >= 0 && fishable(grid, water) && pick('fish', water);
  };
  const built = (b.built ?? 0) >= HOUSE_COST;
  const thirst = b.thirst ?? 0;
  const hunger = b.hunger ?? 0;
  const door = built && b.home !== undefined ? b.home + DOOR_X : -1;
  // out in the winter: stay in until properly warm, under a neighbour's roof if they have none
  const freezing = (b.cold ?? 0) > 70 || (b.goal === 'sleep' && (b.cold ?? 0) > 15);
  const roof = door >= 0 || !freezing ? door : neighbourDoor(people, x);

  // the hurt make their way to the hospital, and stay until they have mended
  const hospital = hospitalDoor(storeOf(grid));
  if (hospital >= 0 && !b.healer && b.alarm === undefined && thirst < 75 && hunger < 75 && (b.health < 65 || (b.goal === 'cure' && b.health < 85)) && canWalk(grid, x, hospital, y) && pick('cure', hospital)) return;

  if (b.size !== undefined) {
    if (freezing && roof >= 0 && b.alarm === undefined && thirst < 75 && hunger < 75 && pick('sleep', roof)) return;
    // a child: indoors in an emergency or the cold, otherwise close to a parent
    if ((b.alarm !== undefined || b.chilled || b.night || (b.tired ?? 0) > 70) && door >= 0 && !(b.alarm !== undefined && b.home !== undefined && Math.abs(b.alarm - b.home - 8) < 20)) {
      pick(b.alarm !== undefined || b.chilled ? 'shelter' : 'sleep', door);
      return;
    }
    if (b.alarm !== undefined && pick('flee', fleeFrom(grid, b.alarm, x))) return;
    if (thirst > 55 && pick('drink', seek(grid, x, y, skip, isDrink))) return;
    if (hunger > 65 && (pick('eat', seek(grid, x, y, skip, isFood)) || gather())) return;
    const parent = people.find((e) => e.id === b.parent)?.body;
    if (parent && parent.alive) {
      pick('follow', Math.round(parent.ax ?? parent.pts[2].x) + (ent.id % 2 ? 4 : -4));
      return;
    }
    if (door >= 0 && pick('sleep', door)) return;
    b.goal = undefined;
    b.to = undefined;
    return;
  }

  if (b.alarm !== undefined) {
    const threatened = built && b.home !== undefined && Math.abs(b.alarm - b.home - 8) < 20;
    const child = people.find((e) => e.body?.parent === ent.id && e.body.size !== undefined && e.body.alive)?.body;
    // a mother sees her child to safety first
    if (child && !child.indoors && ent.id % 2 === 0) {
      const cx = Math.round(child.ax ?? child.pts[2].x);
      if (Math.abs(cx - x) > 6 && pick('follow', cx)) return;
      if (door >= 0 && !threatened && pick('shelter', door)) return;
      if (pick('flee', fleeFrom(grid, b.alarm, x))) return;
    }
    if (b.alarmFire) {
      // fight it: fill up at the pool, then throw the water on the flames
      if ((b.bucket ?? 0) > 0) {
        if (pick('douse', b.alarm)) return;
      } else {
        // only water that can be reached without passing through the flames
        const fire = b.alarm;
        const side = x >= fire ? 1 : -1;
        const water = seek(grid, x, y, skip, (g, i) => isDrink(g, i) && ((i % g.width) - fire) * side > 0);
        if (water >= 0 && Math.abs(water - x) <= WATER_RUN && pick('drink', water)) return;
        // otherwise smother it with earth dug a few steps back from it
        if (pick('dig', Math.max(2, Math.min(grid.width - 3, fire + side * 9)))) return;
      }
    }
    if (door >= 0 && !threatened && pick('shelter', door)) return;
    if (pick('flee', fleeFrom(grid, b.alarm, x))) return;
  }
  // someone parched who has set off for water keeps to it: choosing afresh on every rise of the
  // ground had them turning to and fro between two pools until they died
  if (b.goal === 'drink' && b.to !== undefined && (b.thirst ?? 0) > 60 && b.alarm === undefined && !b.chilled && Math.abs(b.to - x) > 4 && b.to !== skip) {
    for (let cy = Math.max(0, y - 7); cy <= Math.min(grid.height - 1, y + ROPE); cy++) if (isDrink(grid, cy * grid.width + b.to)) return;
  }
  // the order that keeps someone alive: warmth first, then water, food and only then rest
  if (b.chilled && door >= 0 && pick('shelter', door)) return;
  // nobody with a roof stays out in a storm unless they must
  if (b.storm && door >= 0 && (b.thirst ?? 0) < 70 && (b.hunger ?? 0) < 70 && pick('shelter', door)) return;
  // somebody is waiting on the end of a rope
  if (b.saving !== undefined && b.to !== undefined && pick('rope', b.to)) return;
  const store = storeOf(grid);
  // nobody goes hungry at the bottom of the mine: up and out first
  if ((thirst > 45 || hunger > 55 || b.night) && !b.haul && inMine(grid, x, y)) {
    const out = incline(grid)!.x - 6;
    if (canWalk(grid, x, out, y) && pick('climb', out)) return;
  }
  // out of a gallery first
  const gallery = isSettled(store) ? inBore(store, x, y) : undefined;
  if (gallery && (thirst > 45 || hunger > 55 || b.night) && !b.haul && pick('climb', gallery.x - gallery.dir * 6)) return;
  // a new age: whoever is not in want comes to the square to cheer
  const square = store.x >= 0 ? store.x : door;
  if (store.feast && square >= 0 && !b.night && b.alarm === undefined && thirst <= 60 && hunger <= 60 && canWalk(grid, x, square, y) && pick('feast', square + ((ent.id * 5) % 23) - 11)) return;
  if (b.goal === 'feast') b.goal = undefined;
  // the handcart is put away once there is a train to carry the loads
  b.cart = b.size === undefined && has(store, 'wheel') && !has(store, 'railway');
  // ore off the face is put down at the mine mouth, and the digger goes back to digging
  if (b.haul && b.mined) {
    // down in the working the basket goes into the cart, which is what carries it out
    const cart = store.mine && x >= store.mine.x0 - 12 ? cartStand(grid, store) : undefined;
    if (cart !== undefined && canWalk(grid, x, cart, y) && pick('load', cart)) return;
    if (pick('drop', mineHead(grid))) return;
  }
  // with no house yet, a basket is set down as the village's first stock where they stand
  const stores = store.x >= 0 ? store.x : door >= 0 ? door : isSettled(store) ? x : -1;
  if (b.haul && isSettled(store) && thirst < 70 && hunger < 70 && stores >= 0 && pick('haul', stores)) return;
  if (b.cargo && stores >= 0 && thirst < 70 && hunger < 70 && pick('haul', stores)) return;
  // the porter: one at a time takes the heap at the mine down to the store
  if (b.size === undefined && !b.haul && !b.cargo && !portersElse(b, people) && !has(store, 'railway') && stores >= 0 && thirst <= 45 && hunger <= 45 && !b.night && (piled(grid) >= porterLoad(!!b.cart) || (piled(grid) > 0 && !people.some((e) => e.body?.goal === 'tunnel'))) && !people.some((e) => e.id !== ent.id && (e.body?.goal === 'cart' || e.body?.cargo))) {
    if (canWalk(grid, x, mineHead(grid), y) && pick('cart', mineHead(grid))) return;
  }
  // what the chief has asked for: three hands at most, and none who cannot walk there
  if (store.orders?.length && thirst < 90 && hunger < 90 && people.filter((e) => e.id !== ent.id && e.body?.goal === 'order').length < 3) {
    const order = store.orders.find((o) => (o.act === 'goto' && o.person !== undefined ? o.person === ent.id : o.person !== ent.id) && canWalk(grid, x, o.x, y));
    if (order && pick('order', order.x)) return;
  }
  // a hole that has swallowed a house cuts the village in two: a few of them drop what they are
  // doing, carry off the wreckage and fill it, before anyone goes thirsty on the wrong side
  if (!b.night && thirst < 90 && hunger < 90 && people.filter((e) => e.id !== ent.id && e.body?.goal === 'mend').length < 3) {
    const job = mendJob(grid, homesOf(people), x);
    if (job && canWalk(grid, x, job.stand, y) && pick('mend', job.stand)) return;
  }
  // what can be got at without crossing a gap that lies ahead
  let reachable = (want: (g: Grid, i: number) => boolean) => want;
  // a gap is only worth planks when there is something to cross it for
  if (b.gap) {
    const column = nextPlank(grid, b, x);
    if (column < 0) b.gap = undefined;
    else {
      const dir = column >= x ? 1 : -1;
      const edge = column - dir;
      const thisSide = (want: (g: Grid, i: number) => boolean) => (g: Grid, i: number) => want(g, i) && ((i % g.width) - edge) * dir < 0;
      reachable = thisSide;
      // a crossing is built only for something that is wanted and can be had nowhere but over there
      const far = column + dir * (Math.abs(b.gap.to - column) + 1);
      const overThere = (want: (g: Grid, i: number) => boolean) =>
        seek(grid, x, y, skip, thisSide(want)) < 0 && seek(grid, x, y, skip, (g, i) => want(g, i) && ((i % g.width) - far) * dir >= 0) >= 0;
      // and one that is begun gets finished: half a bridge is a trap
      const left = Math.min(b.gap.from, b.gap.to);
      let begun = false;
      for (let k = 0; k <= Math.abs(b.gap.to - b.gap.from); k++) begun ||= grid.seed[b.gap.y * grid.width + left + k] === PART.PLANK;
      const needed =
        begun ||
        (thirst > 45 && overThere(isDrink)) ||
        (hunger > 45 && store.food <= 0 && overThere(isFood)) ||
        (!built && (b.wood ?? 0) + store.wood + (store.logs ?? 0) > 0 && overThere(isTimber));
      if (needed) {
      if ((b.wood ?? 0) <= 0) takeLogs(grid, b);
      if ((b.wood ?? 0) > 0) {
        if (pick('bridge', column - dir * 3)) return;
      } else if (store.x >= 0 && store.wood > 0 && (store.x - (column - dir)) * dir <= 0) {
        if (pick('store', store.x)) return;
      } else {
        // timber from this side of the gap: the far side is what they cannot reach yet
        const pile = store.logAt;
        if ((store.logs ?? 0) > 0 && pile !== undefined && (pile - (column - dir)) * dir <= 0 && pick('wood', pile)) return;
        if (pick('wood', seek(grid, x, y, skip, thisSide(isTimber)))) return;
      }
      }
    }
  }

  if (thirst > 75 && pick('drink', seek(grid, x, y, skip, reachable(isDrink)))) return;
  // nothing within reach: what about the other side of that wall?
  if (thirst > 75 && pick('drink', seek(grid, x, y, skip, reachable(isDrink), SIGHT, true))) return;
  if (hunger > 85 && seek(grid, x, y, skip, reachable(isFood)) < 0 && pick('eat', seek(grid, x, y, skip, reachable(isFood), SIGHT, true))) return;
  if (hunger > 85 && (pick('eat', seek(grid, x, y, skip, reachable(isFood))) || gather())) return;
  // the healer goes to whoever is worst off
  if (b.healer && thirst < 75 && hunger < 75) {
    const patient = patientOf(people, ent);
    const at = patient ? Math.round(patient.body!.pts[2].x) : -1;
    if (built && hospital >= 0 && canWalk(grid, x, hospital, y)) {
      // the doctor stays at the hospital, and only goes out to someone who cannot come in
      if (patient && (Math.abs(at - hospital) <= 9 || patient.body!.health < 25 || !canWalk(grid, at, hospital, y)) && pick('heal', at)) return;
      if ((patient || !b.night) && thirst <= 45 && hunger <= 45 && (b.tired ?? 0) <= 70 && pick('post', hospital)) return;
    } else if (patient && pick('heal', at)) return;
  }
  // fish in the water are there to be caught, before anyone is starving
  if (b.size === undefined && !b.night && hunger > 25 && thirst < 70 && (b.food ?? 0) < 2 && !b.lunch && pick('fish', fishBank(grid, people, x, (to) => canWalk(grid, x, to, y)))) return;
  // the village hearth: warm up at it, and feed it when it has gone out
  const hearth = store.hearth;
  if (hearth && b.winter && thirst < 75 && hunger < 75) {
    if (hearth.lit <= 0 && (b.wood ?? 0) > 0 && pick('warm', hearth.x - 4)) return;
    if (hearth.lit > 0 && (b.cold ?? 0) > 40 && door < 0 && pick('warm', hearth.x + (ent.id % 2 ? 5 : -5))) return;
  }
  // chilled through: indoors until warm again
  if (freezing && roof >= 0 && thirst < 75 && hunger < 75 && pick('sleep', roof)) return;
  // the badly hurt rest at home until they mend
  if (b.health < 65 && door >= 0 && thirst < 60 && hunger < 60 && pick('sleep', door)) return;
  // at night the housed go home to bed
  if (b.night && door >= 0 && thirst < 75 && hunger < 75 && pick('sleep', door)) return;
  if ((b.tired ?? 0) > 70) {
    // if the way home is shut, sleep where they are
    const bed = door >= 0 ? door : x;
    if (pick('sleep', skip !== undefined && Math.abs(bed - skip) < 6 ? x : bed)) return;
  }
  // with water piped to the house, home is the place to drink
  if (thirst > 45 && door >= 0 && pumped(store) && Math.abs(door - x) < 120 && canWalk(grid, x, door, y) && pick('pour', door)) return;
  if (thirst > 45 && thirst >= hunger && pick('drink', seek(grid, x, y, skip, reachable(isDrink)))) return;
  // bread that is already baked comes before picking wild greens
  if (hunger > 45 && store.food > 0) {
    if (store.x >= 0) {
      if (pick('store', store.x)) return;
    } else if (millDone(store) && pick('bread', store.mill!.x + 5)) return;
  }
  if (hunger > 45 && (pick('eat', seek(grid, x, y, skip, reachable(isFood))) || gather())) return;
  if (thirst > 45 && pick('drink', seek(grid, x, y, skip, reachable(isDrink)))) return;
  // somebody in each house keeps the water jar filled, before it runs dry
  if (built && b.home !== undefined && door >= 0 && !b.haul) {
    if (b.pail && pick('pour', door)) return;
    const jar = jarOf(store, b.home);
    const evening = (store.now ?? 0) % CYCLE > dayLength(store.now ?? 0) * 0.75;
    const sent = people.some((e) => e.id !== ent.id && e.body?.home === b.home && (e.body?.goal === 'draw' || e.body?.pail));
    if (!sent && !b.night && thirst < 70 && (jar <= 0 || (evening && jar <= 2))) {
      const water = seek(grid, x, y, skip, reachable(isDrink));
      if (water >= 0 && canWalk(grid, x, water, y) && pick('draw', water)) return;
    }
  }
  // no pavilion store yet: the bread is at the mill
  const town = storeOf(grid);
  if (hunger > 45 && town.food > 0 && millDone(town) && pick('bread', town.mill!.x + 5)) return;
  // other living things: pests are dealt with, crabs caught, and a child stops to look at a frog
  {
    const all = grid.creatures ?? [];
    const spider = nearest(all, ['spider'], x, y, b.size === undefined ? 70 : 30);
    // frogs and fireflies are worth stopping for, now and then
    const friend = !(b.watched! < 0) && !b.night && thirst <= 50 && hunger <= 50 ? nearest(all, ['frog', 'firefly'], x, y, b.size === undefined ? 24 : 60) : undefined;
    if (b.size !== undefined) {
      if (spider && pick('flee', Math.max(2, Math.min(grid.width - 3, x + (x >= spider.x ? 24 : -24))))) return;
      if (friend && pick('watch', Math.round(friend.x))) return;
    } else if (b.health > 45 && thirst <= 70 && hunger <= 75) {
      if (spider && canWalk(grid, x, Math.round(spider.x), y) && pick('swat', Math.round(spider.x))) return;
      if (store.pest !== undefined && canWalk(grid, x, store.pest, y) && pick('swat', store.pest)) return;
      const crab = !b.night ? nearest(all, ['crab'], x, y, 70) : undefined;
      if (crab && canWalk(grid, x, Math.round(crab.x), y) && pick('catch', Math.round(crab.x))) return;
      if (friend && !spider && pick('watch', x)) return;
    }
  }
  // salt, ash or oil lying about is carried in, by one pair of hands at a time
  if (b.size === undefined && !b.haul && !b.cargo && !b.night && thirst <= 45 && hunger <= 45) {
    const put = store.x >= 0 ? store.x : door;
    if (b.sack && put >= 0 && canWalk(grid, x, put, y) && pick('stow', put)) return;
    if (!b.sack && put >= 0 && !people.some((e) => e.id !== ent.id && (e.body?.goal === 'gather' || e.body?.sack))) {
      const heap = seek(grid, x, y, skip, isLoose);
      if (heap >= 0 && canWalk(grid, x, heap, y) && pick('gather', heap)) return;
    }
  }
  // timber already felled is picked up before anyone thinks of felling more
  // a damaged home is mended before anything that can wait
  const stock = (b.wood ?? 0) + (b.stone ?? 0);
  const fetch = (): boolean => {
    // felled timber is used up before another tree comes down
    if (takeLogs(grid, b)) {
      b.goal = undefined;
      return true;
    }
    if ((store.logs ?? 0) > 0 && store.logAt !== undefined && canWalk(grid, x, store.logAt, y)) return pick('wood', store.logAt);
    if (pick('wood', seek(grid, x, y, skip, isStone)) || pick('wood', seek(grid, x, y, skip, isTimber))) return true;
    // nothing left to cut: draw on what has been laid by
    return store.x >= 0 && store.wood + store.stone > 0 && pick('store', store.x);
  };
  if (built && b.home !== undefined && b.homeY !== undefined) {
    if (brokenRow(grid, b.home, b.homeY, HOUSE_COST, houseRow) >= 0) {
      if (stock > 0) {
        b.fix = undefined;
        if (pick('repair', b.home + 9)) return;
      } else if (fetch()) return;
    } else if (timberWallRow(grid, b.home, b.homeY) >= 0) {
      // stone has turned up: wooden walls are rebuilt in it, which fire cannot touch
      if ((b.stone ?? 0) > 0) {
        b.fix = undefined;
        if (pick('repair', b.home + 9)) return;
      } else if (thirst <= 45 && hunger <= 45 && pick('wood', seek(grid, x, y, skip, isStone))) return;
    }
  }
  if (store.x >= 0) {
    // hungry with nothing growing within reach: eat from the store
    if (hunger > 45 && store.food > 0 && pick('store', store.x)) return;
    // building material already laid by saves a trip
    const short = built ? stock === 0 && b.home !== undefined && b.homeY !== undefined && brokenRow(grid, b.home, b.homeY, HOUSE_COST, houseRow) >= 0 : stock < HOUSE_COST - (b.built ?? 0);
    if (short && store.wood + store.stone > 0 && pick('store', store.x)) return;
  }
  // a tool in the hand saves far more work than it costs to make
  if (thirst <= 45 && hunger <= 45) {
    const heap = seek(grid, x, y, skip, isStone);
    const next = nextTool(b, ((b.knows ?? 0) & TOOLS) !== 0, built, (b.stone ?? 0) > 0 || heap >= 0);
    if (next) {
      const cost = next.level === 1 ? COST.wooden : COST.stone;
      if ((b.wood ?? 0) >= cost.wood && (b.stone ?? 0) >= cost.stone) {
        b.making = next.tool;
        // at the doorstep for those who have one, otherwise where they stand
        const bench = b.goal === 'craft' && b.to !== undefined ? b.to : built && b.home !== undefined ? b.home + 9 : x;
        if (pick('craft', bench)) return;
      } else if ((b.stone ?? 0) < cost.stone) {
        if (pick('wood', heap)) return;
      } else if (fetch()) return;
    }
  }
  // public buildings going up or damaged, and other people's half-built houses, need hands.
  // Builders spread themselves over the sites and then double up, the fewest-manned first
  const sites = store.works?.filter(wantsWork) ?? [];
  const builders = people.filter((e) => e.body?.alive && e.body.size === undefined && e.body!.job === 'builder').sort((a, c) => a.id - c.id);
  // with more than one builder, the second sees to the street while the rest put up buildings
  const paver = builders.length > 1 && builders[1].id === ent.id && !!store.road && has(store, 'paving') && (store.road.laid ?? 0) <= store.road.x1 - store.road.x0;
  const houseFirst = builders.length < 2 && sites[0]?.done === 0 && b.job === 'builder' && built && stock > 0 && !!houseJob(grid, people);
  if (!houseFirst && !paver && thirst <= 45 && hunger <= 45 && !b.night && b.size === undefined && (b.job === 'builder' || builders.length === 0)) {
    const manned = (cx: number) => people.filter((e) => e.id !== ent.id && (e.body?.goal === 'raise' || e.body?.goal === 'assist') && Math.abs((e.body.to ?? -99) - cx) <= 7).length;
    const targets: Array<{ x: number; goal: 'raise' | 'assist'; fix?: [number, number] }> = sites.map((w) => ({ x: w.x + 3 + (ent.id % 5), goal: 'raise' as const }));
    if (b.job === 'builder' && built) {
      for (const e of people) {
        const o = e.body;
        if (e.id === ent.id || !o?.alive || o.home === undefined || o.homeY === undefined || !o.built || o.built >= HOUSE_COST) continue;
        targets.push({ x: o.home + 9, goal: 'assist', fix: [o.home, o.homeY] });
      }
    }
    // on a tie a family still without a roof comes before a public building
    const t = targets.filter((c) => canWalk(grid, x, c.x, y)).sort((a, c) => manned(a.x) - manned(c.x) || (a.goal === 'assist' ? 0 : 1) - (c.goal === 'assist' ? 0 : 1))[0];
    if (t) {
      if (t.goal === 'assist') {
        const o = ownerOf(people, t.fix![0])!;
        if ((b[material(o, o.built ?? 0)] ?? 0) > 0) {
          b.fix = t.fix;
          if (pick('assist', t.x)) return;
        } else if (fetch()) return;
      } else if (pick('raise', t.x)) return;
    }
  }
  // the builder looks after every house: holes are closed first, then old ones brought up to date,
  // whenever no public building is waiting on them
  if (b.job === 'builder' && b.size === undefined && built && thirst <= 45 && hunger <= 45 && !b.night) {
    const job = houseJob(grid, people);
    if (job && canWalk(grid, x, job.x + 9, y)) {
      if (stock > 0) {
        b.fix = [job.x, job.floor];
        if (pick(job.what, job.x + 9)) return;
      } else if (fetch()) return;
    }
  }
  // sand heaped or water lying on the street is shovelled off and drained
  if (store.road && (b.job === 'builder' || builders.length === 0) && b.size === undefined && !b.haul && !b.cargo && thirst <= 65 && hunger <= 65 && !b.night && people.filter((e) => e.id !== ent.id && e.body?.goal === 'grade').length < 3) {
    const plan = grading(grid, store, people, x, y)!;
    const cx = gradeColumn(grid, x, plan.ground, plan.keep);
    if (cx >= 0 && canWalk(grid, x, cx + (cx > x ? -3 : 3), y) && pick('grade', cx)) return;
  }
  // cobbling the street, once the village knows how
  const road = store.road;
  if (road && b.job === 'builder' && has(store, 'paving') && (road.laid ?? 0) <= road.x1 - road.x0 && thirst <= 45 && hunger <= 45 && !b.night) {
    if (pick('pave', road.x0 + (road.laid ?? 0))) return;
  }
  if (isSettled(store) && b.size === undefined && !b.haul && !b.cargo && thirst <= 45 && hunger <= 45 && !b.night) {
    const others = (goal: Goal) => people.filter((e) => e.id !== ent.id && e.body?.goal === goal).length;
    // after ore shut in rock, two at most to the galleries
    // the gatherer at any time; others only once their own roof is up, so houses still get built
    if ((b.job === 'gatherer' || (built && b.job !== 'builder')) && others('bore') < 2) {
      const at = boreFor(grid, store, x, y, oresWanted(store));
      if (at) {
        const stand = boreStand(at.bore, at.k);
        if (canWalk(grid, x, stand, y) && pick('bore', stand)) {
          store.bores ??= [];
          if (!store.bores.includes(at.bore)) store.bores.push(at.bore);
          return;
        }
      }
    }
    // the ground of the village: bumps off, pits filled, puddles gone
    // an unhoused hand levels too: on rolling ground there is nowhere to build until it is done
    if (others('grade') < (built ? 2 : 3)) {
      const plan = grading(grid, store, people, x, y);
      const cx = plan ? gradeColumn(grid, x, plan.ground, plan.keep) : -1;
      if (cx >= 0 && canWalk(grid, x, cx + (cx > x ? -3 : 3), y) && pick('grade', cx)) return;
    }
  }
  // once iron is known a miner puts together a cart to run the ore out on rails
  if (takesOn(b, people, 'miner') && !b.haul && b.size === undefined && thirst <= 45 && hunger <= 45 && !b.night && canRig(store) && !people.some((e) => e.id !== ent.id && e.body?.goal === 'rig')) {
    const gallery = store.bores?.find((o) => o.floors.length);
    const stand = store.mine && has(store, 'mining') ? store.mine.x0 + 7 : gallery ? gallery.x - gallery.dir * 4 : -1;
    if (stand >= 0 && canWalk(grid, x, stand, y) && pick('rig', stand)) return;
  }
  // no timber for the cart itself: a miner goes for it
  if (takesOn(b, people, 'miner') && !b.haul && b.size === undefined && thirst <= 45 && hunger <= 45 && !b.night && has(store, 'iron') && !cartReady(store) && (store.mats?.wood ?? 0) < CART_COST.wood && !people.some((e) => e.id !== ent.id && e.body?.supplying)) {
    const tree = (store.logs ?? 0) >= 2 ? store.logAt ?? x : seek(grid, x, y, skip, isTimber, grid.width);
    b.seeking = 'wood';
    if (tree >= 0 && pick('mine', tree)) {
      b.supplying = true;
      return;
    }
  }
  // with more than one miner, one sees to the cart's road: lays the rails, and fetches the timber
  // for them when the store has none
  if (takesOn(b, people, 'miner') && !b.haul && b.size === undefined && thirst <= 45 && hunger <= 45 && !b.night && cartReady(store) && !people.some((e) => e.id !== ent.id && (e.body?.goal === 'lay' || e.body?.supplying))) {
    const site = railSite(grid, store);
    if (site) {
      if ((store.mats?.wood ?? 0) >= 1) {
        if (canWalk(grid, x, site.x, y) && pick('lay', site.x)) return;
      } else {
        const tree = (store.logs ?? 0) >= 2 ? store.logAt ?? x : seek(grid, x, y, skip, isTimber, grid.width);
        b.seeking = 'wood';
        if (tree >= 0 && pick('mine', tree)) {
          b.supplying = true;
          return;
        }
      }
    }
  }
  b.supplying = undefined;
  // the tree farm: empty places are planted, the wild woods cleared and the grown trees felled
  const farm = store.grove;
  if (farm && (takesOn(b, people, 'lumber') || b.job === 'builder') && !b.haul && b.size === undefined && thirst <= 45 && hunger <= 45 && !b.night && (b.tired ?? 0) <= 60) {
    const bare = farm.spots.find((s) => !heightAt(grid, farm, s));
    if (bare !== undefined && !people.some((e) => e.id !== ent.id && e.body?.goal === 'forest') && canWalk(grid, x, bare - 2, y) && pick('forest', bare - 2)) return;
    // one person at a time goes felling
    if (built && !people.some((e) => e.id !== ent.id && e.body?.goal === 'mine' && e.body.seeking === 'wood')) {
      let tree = wildTree(grid, store, x, (i) => isTimber(grid, i) && canWalk(grid, x, i % grid.width, y));
      const ripeOne = farm.spots.find((s) => grown(grid, farm, s));
      if (tree < 0 && ripeOne !== undefined && (store.logs ?? 0) < 8) tree = ripeOne;
      if (tree >= 0 && canWalk(grid, x, tree, y)) {
        b.seeking = 'wood';
        if (pick('mine', tree)) return;
      }
    }
  }
  // digging: the step wanted next needs ore, and none lies open, so it has to be cut for
  if (takesOn(b, people, 'miner') && !b.haul && b.size === undefined && thirst <= 45 && hunger <= 45 && !b.night && people.filter((e) => e.id !== ent.id && e.body?.goal === 'tunnel').length < 2) {
    const ore = openSteps(store).some((t) => ORES.some((r) => short(store, t, r) > (store.pile?.[r] ?? 0) && seek(grid, x, y, skip, open(isSeam(r)), grid.width) < 0));
    // once there is an engine to feed and a train to fill, the mine is worked on to its end
    let k = ore || cartReady(store) || has(store, 'steam') ? face(grid) : -1;
    // the incline is finished: on to the veins beneath it
    if (k < 0 && has(store, 'mining')) k = openVein(grid)?.k ?? -1;
    if (k >= 0) {
      // two at most, and the second keeps a pace behind so they are not on top of each other
      const stand = incline(grid)!.x + k - 2 - (people.some((e) => e.id !== ent.id && e.body?.goal === 'tunnel') ? 3 : 0);
      if (canWalk(grid, x, stand, y) && pick('tunnel', stand)) return;
    }
  }
  // learning: fetch what the next step of the tree is short of, a couple of people at a time
  const camp = store.x >= 0 ? store.x : door;
  if (built && camp >= 0 && thirst <= 45 && hunger <= 45 && !b.night && (b.tired ?? 0) <= 60) {
    if (b.haul) {
      if (pick('haul', camp)) return;
    } else if (b.size === undefined && people.filter((e) => e.id !== ent.id && (e.body?.goal === 'mine' || e.body?.goal === 'haul')).length < 2) {
      const at: Partial<Record<Raw, number>> = {};
      const find = (raw: Raw): number => {
        // timber already cut counts as wood to be had
        if (raw === 'wood' && (store.logs ?? 0) >= 2) return store.logAt ?? x;
        if (at[raw] !== undefined) return at[raw];
        const sought = raw === 'wood' ? isTimber : open(raw === 'stone' ? isRock : isSeam(raw));
        // everyone knows where the mine is, however far
        let found = seek(grid, x, y, skip, sought, grid.width);
        // in drawn rock ore is tunnelled for, never picked off the face
        if (isSettled(store) && raw !== 'wood' && raw !== 'stone' && boreFor(grid, store, x, y, new Set([raw]))) return (at[raw] = -1);
        // ore shut inside a drawn hill is tunnelled for from its foot
        if (found < 0 && raw !== 'wood' && isWild(store)) found = foot(grid, x, y, sought, (from, to) => canWalk(grid, from, to, y));
        // no clay seam drawn: it is puddled from earth dug where they stand
        if (found < 0 && raw === 'clay' && isWild(store)) found = seek(grid, x, y, skip, isEarth, grid.width);
        return (at[raw] = found);
      };
      const next = nextTech(store, store.marks?.season ?? '', (raw) => find(raw) >= 0);
      // each fetches what belongs to their craft first
      const own = (r: Raw) => (b.speciality === 'lumber' ? r === 'wood' : b.speciality === 'mason' ? r === 'stone' || r === 'clay' : r === 'coal' || r === 'copper' || r === 'iron');
      const want = next && (RAWS.find((r) => own(r) && short(store, next, r) > 0 && find(r) >= 0) ?? RAWS.find((r) => short(store, next, r) > 0));
      if (want) {
        b.seeking = want;
        if (pick('mine', find(want))) return;
      }
    }
  }
  // food comes before a roof: a standing crop is brought in even by the unhoused
  if (!built && town.need === 'food' && thirst <= 45 && farmWork(grid, b, x, y, people, pick, fetch)) return;
  if (!built) {
    const need = HOUSE_COST - (b.built ?? 0);
    if (stock >= need) {
      if (b.home !== undefined) {
        if (pick('build', b.home + 9)) return;
      } else {
        // look for a level plot nearby
        for (let r = 0; r <= 60; r++) {
          for (let s = -1; s <= 1; s += 2) {
            const wx = x + r * s;
            if (buildingPlot(grid, wx, y) >= 0 && canWalk(grid, x, wx + 9, y)) {
              b.home = wx;
              b.homeY = buildingPlot(grid, wx, y);
              if (pick('build', wx + 9)) return;
            }
          }
        }
        // drawn land with no level plot: make one
        if (isWild(store)) {
          const flat = levelPlot(grid, b, x, y, WIDE, EAVE + 4, HOUSE_COST, (wx, _floor, [left, right]) =>
            canWalk(grid, x, wx + 9, y) && !onWork(store, left, right) && !people.some((e) => e.id !== ent.id && e.body?.home !== undefined && Math.abs(e.body.home - wx) < right - left),
            (i, r) => {
              const lengths = fellTree(grid, r, i);
              if (!store.logs) store.logAt = i % grid.width;
              store.logs = (store.logs ?? 0) + lengths * woodLoad(b);
            });
          if (flat) {
            b.home = flat.x;
            b.homeY = flat.floor;
            if (pick('build', flat.x + 9)) return;
          }
        }
      }
    }
    if (stock < need && fetch()) return;
  } else {
    const knows = b.knows ?? 0;
    if (knows & WELL && thirst <= 45 && hunger <= 45) {
      // one well for the village, raised by whoever starts it
      const other = people.some((e) => e.id !== ent.id && e.body?.wellX !== undefined && !e.body.fireWell);
      if (!other && (b.wellRows ?? 0) < WELL_ROWS) {
        if (stock < 2) {
          if (fetch()) return;
        } else {
          if (b.wellX === undefined && beside(grid, b, x, y, people)) b.wellRows = 0;
          if (b.wellX !== undefined && pick('invent', b.wellX + 3)) return;
        }
      }
    }
    // the village well comes first; this one is for the houses
    if (knows & WELL && people.some((e) => !e.body?.fireWell && (e.body?.wellRows ?? 0) >= WELL_ROWS) && thirst <= 45 && hunger <= 45 && b.home !== undefined && b.homeY !== undefined && (b.wellX === undefined || b.fireWell)) {
      const home = b.home;
      // water by the door: one well close to the houses, raised by someone with no well of their own
      const nobodyElse = !people.some((e) => e.body !== b && e.body?.fireWell && e.body.wellX !== undefined);
      // one already begun is finished, though its own spring now counts as water nearby
      const underway = b.fireWell === true && b.wellX !== undefined && (b.wellRows ?? 0) > 0 && (b.wellRows ?? 0) < WELL_ROWS;
      if (underway || (nobodyElse && !wellNear(grid, home, b.homeY))) {
        if (!b.fireWell || b.wellX === undefined || (b.wellRows ?? 0) >= WELL_ROWS) {
          const before = [b.wellX, b.wellY, b.wellRows] as const;
          if (beside(grid, b, home, y, people) && Math.abs(b.wellX! - home) <= 45) {
            b.wellRows = 0;
            b.fireWell = true;
          } else [b.wellX, b.wellY, b.wellRows] = before;
        }
        if (b.fireWell && b.wellX !== undefined && (b.wellRows ?? 0) < WELL_ROWS) {
          if ((b.stone ?? 0) + (b.wood ?? 0) > 0) {
            if (pick('invent', b.wellX + 3)) return;
          } else if (fetch()) return;
        }
      }
    }
    if (knows & FIREBREAK && b.home !== undefined && b.homeY !== undefined && thirst <= 45 && hunger <= 45) {
      if (pick('clear', brush(grid, b.home, b.homeY, skip))) return;
    }
    if (thirst <= 45 && hunger <= 45 && farmWork(grid, b, x, y, people, pick, fetch)) return;
    if (store.x >= 0 && thirst <= 45 && hunger <= 45) {
      // lay things by for harder days
      if ((b.food ?? 0) >= 2 && store.food < foodRoom(store, STORE_LIMIT.food) && pick('store', store.x)) return;
      if (stock >= 4 && store.wood + store.stone < STORE_LIMIT.wood + (builtWork(store, 'market') ? 20 : 0) && pick('store', store.x)) return;
      if (b.job === 'farmer' && store.food < foodRoom(store, STORE_LIMIT.food) && (b.food ?? 0) < 2 && pick('harvest', seek(grid, x, y, skip, isFood))) return;
      if (b.job === 'gatherer' && store.wood < 20 && stock < 4 && fetch()) return;
      // gatherers fill the store from the trees and the pond while there is room
      if (b.job === 'gatherer' && store.food < foodRoom(store, STORE_LIMIT.food) / 2 && (b.food ?? 0) < 2 && gather()) return;
    }
    if (b.home !== undefined && !isPurpose(b.goal) && pick('farm', garden(grid, b.home, x, y, skip))) return;
    // through working hours they are to be found at their place of work; the evening is their own
    // (one spell in three is left free while the pavilion is going up, or when they miss company)
    const spare = (!hallDone(grid, b) || (b.company ?? 100) <= 60) && (Math.floor((store.now ?? 0) / 1200) + ent.id) % 3 === 0;
    const working = !spare && (store.now ?? 0) % CYCLE < dayLength(store.now ?? 0) * 0.6;
    if (thirst <= 45 && hunger <= 45 && !b.night && (b.tired ?? 0) <= 60 && working && !isPurpose(b.goal)) {
      const post = workPost(store, b);
      if (post >= 0 && canWalk(grid, x, post, y) && pick('post', post)) return;
    }
    // everything needed is there: now for what makes a life
    if (thirst <= 45 && hunger <= 45 && choosePurpose(grid, ent, b, x, y, people, pick)) return;
  }
  b.goal = undefined;
  b.to = undefined;
}

/** A miner leaves the heap at the mouth to others while there is anyone else to carry it. */
const portersElse = (b: BodyState, people: Entity[]): boolean =>
  b.speciality === 'miner' && people.some((e) => e.body !== b && e.body?.alive && e.body.size === undefined && !e.body.healer && e.body.speciality !== 'miner');

/** Which ores are worth driving after: those the store is not yet heaped with. */
export function oresWanted(store: Store): Set<Raw> {
  // with a cart to run it out, the mine is worked far past what is needed today
  const enough = cartReady(store) ? 300 : 90;
  return new Set(ORES.filter((r) => (store.mats?.[r] ?? 0) < enough));
}

/** The ground the village levels on drawn land, and the floors it must meet on the way. */
export function grading(grid: Grid, store: Store, people: Entity[], x: number, y: number): { ground: Span; keep: Span[] } | undefined {
  const homes: Array<[number, number]> = people.flatMap((e): Array<[number, number]> => {
    const o = e.body;
    return o?.home !== undefined && o.homeY !== undefined ? [[o.home, o.homeY]] : [];
  });
  // a village laid out beforehand has its street to keep flat and dry
  const road = store.road;
  if (road) {
    // water lying below the street is a stream or a pool and is left be; above it, it is a flood
    const keep: Span[] = (store.ponds ??= ponds(grid, road.floor + 1, 12)).map(([from, to]) => ({ from, to, level: road.floor }));
    for (const [h, floor] of homes) keep.push({ from: h - 2, to: h + WIDE + 1, level: floor });
    for (const w of store.works ?? []) keep.push({ from: w.x - 1, to: w.x + 18, level: w.floor });
    for (const g of store.graves ?? []) keep.push({ from: g.x - 2, to: g.x + 2, level: g.floor });
    if (store.cemetery) keep.push({ from: store.cemetery.x - 1, to: store.cemetery.x + store.cemetery.wide, level: store.cemetery.floor });
    if (store.grove) keep.push({ from: store.grove.x - 1, to: store.grove.x + store.grove.wide, level: store.grove.floor });
    if (store.field) keep.push({ from: store.field.x - 1, to: store.field.x + 30, level: store.field.floor });
    return { ground: { from: road.x0, to: road.x1, level: road.floor }, keep };
  }
  if ((store.grade ?? -1) < 0) {
    // the floors already built on, or else the middle height of the ground about them
    const tops = homes.map((h) => h[1]);
    for (let cx = x - 45; !homes.length && cx <= x + 45; cx++) {
      for (let cy = Math.max(0, y - 14); cy < Math.min(grid.height, y + 20); cy++) {
        const id = grid.type[cy * grid.width + cx];
        if (id !== MAT.SOIL && id !== MAT.WET_SOIL && id !== MAT.SAND) continue;
        tops.push(cy);
        break;
      }
    }
    if (tops.length < (homes.length ? 1 : 30)) return undefined;
    store.grade = tops.sort((a, c) => a - c)[tops.length >> 1];
  }
  const xs = [x, ...homes.map((h) => h[0]), ...(store.bores ?? []).map((o) => o.x)];
  const ground: Span = { from: Math.max(0, Math.min(...xs) - 30), to: Math.min(grid.width - 1, Math.max(...xs) + 45), level: store.grade! };
  const keep: Span[] = homes.map(([h, floor]) => ({ from: h - 2, to: h + WIDE + 1, level: floor }));
  for (const [from, to] of (store.ponds ??= ponds(grid))) keep.push({ from, to, level: store.grade! });
  for (const w of store.works ?? []) keep.push({ from: w.x - 1, to: w.x + 18, level: floorOf(grid, w.x, y - 8) });
  for (const g of store.graves ?? []) keep.push({ from: g.x - 2, to: g.x + 2, level: floorOf(grid, g.x, y - 8) });
  if (store.cemetery) keep.push({ from: store.cemetery.x - 1, to: store.cemetery.x + store.cemetery.wide, level: store.cemetery.floor });
    if (store.grove) keep.push({ from: store.grove.x - 1, to: store.grove.x + store.grove.wide, level: store.grove.floor });
  if (store.field) keep.push({ from: store.field.x - 1, to: store.field.x + 30, level: floorOf(grid, store.field.x, y - 8) });
  // a gallery mouth opens on the ground as it was found
  for (const o of store.bores ?? []) keep.push({ from: Math.min(o.x, o.x + o.dir * o.floors.length), to: Math.max(o.x, o.x + o.dir * o.floors.length), level: o.base });
  return { ground, keep: keep.filter((k) => k.level >= 0) };
}
