import { InvisibleMovementBlocker } from "../../src/content/MovementBlocker";
import { Player } from "../../src/sdk/Player";
import { TestNpc } from "../../src/sdk/testing/TestNpc";
import { TestRegion } from "../../src/sdk/testing/TestRegion";
import { World } from "../../src/sdk/World";

class PathingNpc extends TestNpc {
  override get attackRange() { return 0; }
}

class ThreeTileMovementBlocker extends InvisibleMovementBlocker {
  override get size() { return 3; }
}

test.each([
  [{ x: 5, y: 5 }, { x: 4, y: 5 }],
  [{ x: 5, y: 4 }, { x: 4, y: 4 }],
  [{ x: 5, y: 3 }, { x: 4, y: 3 }],
  [{ x: 6, y: 5 }, { x: 6, y: 6 }],
  [{ x: 6, y: 4 }, { x: 4, y: 4 }],
  [{ x: 6, y: 3 }, { x: 6, y: 2 }],
  [{ x: 7, y: 5 }, { x: 8, y: 5 }],
  [{ x: 7, y: 4 }, { x: 8, y: 4 }],
  [{ x: 7, y: 3 }, { x: 8, y: 3 }],
])("player underneath a 3x3 NPC at %p chooses %p", (playerLocation, expectedDestination) => {
  const region = new TestRegion(20, 20);
  region.world = new World();
  const player = new Player(region, playerLocation);
  const mob = new PathingNpc(region, { x: 5, y: 5 }, { aggro: player });
  region.addPlayer(player);
  region.addMob(mob);
  player.setAggro(mob);

  player.determineDestination();

  expect(player.destinationLocation).toEqual(expectedDestination);
});

test("player underneath a 3x3 NPC is pushed east when its west side is blocked", () => {
  const region = new TestRegion(20, 20);
  region.world = new World();
  const player = new Player(region, { x: 6, y: 4 });
  const mob = new PathingNpc(region, { x: 5, y: 5 }, { aggro: player });
  const blocker = new ThreeTileMovementBlocker(region, { x: 2, y: 5 });
  region.addPlayer(player);
  region.addMob(mob);
  region.addEntity(blocker);
  player.setAggro(mob);

  player.determineDestination();

  expect(player.destinationLocation).toEqual({ x: 8, y: 4 });
});

// Each tick: the target's tile after it moves, the player's tile, and "click" when the target is clicked again first.
type ChaseTick = [target: [number, number], player: [number, number], click?: "click"];
test.each<[string, number, [number, number], [number, number], ChaseTick[]]>([
  [
    "keeps to the clicked route until its last turn, even underneath the target",
    3, [34, 22], [32, 16],
    [[[33, 22], [32, 18]], [[32, 22], [32, 20]], [[32, 22], [31, 20]]],
  ],
  [
    "takes a new route when the target is clicked again before the last turn",
    3, [34, 22], [32, 16],
    [[[33, 22], [32, 18]], [[32, 22], [32, 19], "click"]],
  ],
  [
    "does not take a new route on the tick it runs past the last turn",
    3, [21, 20], [20, 15],
    [[[21, 19], [21, 17]], [[21, 19], [21, 16]]],
  ],
  [
    "follows the target at once when the route has no turn",
    2, [27, 13], [27, 19],
    [[[27, 14], [27, 17]], [[27, 15], [27, 16]]],
  ],
])("a player chasing a moving NPC %s", (_, size, [mobX, mobY], [x, y], ticks) => {
  const region = new TestRegion(53, 53);
  region.world = new World();
  const player = new Player(region, { x, y });
  const mob = new PathingNpc(region, { x: mobX, y: mobY }, { aggro: player });
  jest.spyOn(mob, "size", "get").mockReturnValue(size);
  region.addPlayer(player);
  region.addMob(mob);
  [18, 33].forEach((pillarX) => region.addEntity(new ThreeTileMovementBlocker(region, { x: pillarX, y: 19 })));
  player.running = true;
  player.setAggro(mob);

  const walked = ticks.map(([target, , click]) => {
    if (click) player.setAggro(mob);
    mob.location = { x: target[0], y: target[1] };
    player.movementStep();
    return [player.location.x, player.location.y];
  });

  expect(walked).toEqual(ticks.map(([, expected]) => expected));
});

test("red-x keeps an overlapping NPC stationary while the player walks out from underneath it", () => {
  const region = new TestRegion(20, 20);
  region.world = new World();
  const player = new Player(region, { x: 6, y: 4 });
  const mob = new PathingNpc(region, { x: 5, y: 5 }, { aggro: player });
  player.running = false;
  mob.stunned = 0;
  region.addPlayer(player);
  region.addMob(mob);

  // Clicking the NPC selects its melee perimeter while also making it the
  // player's interaction target before NPC movement is processed.
  player.setAggro(mob);

  mob.movementStep();
  player.movementStep();
  player.attackStep();

  expect(mob.location).toEqual({ x: 5, y: 5 });
  expect(player.location).toEqual({ x: 5, y: 4 });

  mob.movementStep();
  player.movementStep();
  player.attackStep();

  expect(mob.location).toEqual({ x: 5, y: 5 });
  expect(player.location).toEqual({ x: 4, y: 4 });
});

// The open tiles are x 3 to 15 and y 3 to 15.
test.each([
  ["reachable", { x: 6, y: 9 }, { x: 6, y: 9 }],
  ["blocked", { x: 16, y: 9 }, { x: 15, y: 9 }],
  ["beyond the wall", { x: 25, y: 9 }, { x: 15, y: 9 }],
  ["over 10 tiles out", { x: 26, y: 9 }, { x: 12, y: 9 }],
  ["over 10 tiles from the closest tile's row", { x: 1, y: 26 }, { x: 12, y: 9 }],
])("a click on a tile that is %s", (_, click, destination) => {
  const region = new TestRegion(40, 40);
  region.world = new World();
  const player = new Player(region, { x: 12, y: 9 });
  region.addPlayer(player);
  for (let i = 2; i <= 16; i++)
    for (const [x, y] of [[i, 2], [i, 16], [2, i], [16, i]]) region.addEntity(new InvisibleMovementBlocker(region, { x, y }));

  player.moveTo(click.x, click.y);

  expect(player.destinationLocation).toEqual(destination);
});

test("a click inside a 3x3 blocker goes to the closest tile with the shortest route", () => {
  const region = new TestRegion(20, 20);
  region.world = new World();
  const player = new Player(region, { x: 10, y: 9 });
  region.addPlayer(player);
  region.addEntity(new ThreeTileMovementBlocker(region, { x: 5, y: 10 }));

  // The corner (7, 8) is one tile from both (8, 8) and (7, 7).
  player.moveTo(7, 8);

  expect(player.destinationLocation).toEqual({ x: 8, y: 8 });
});
