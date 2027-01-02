import { DinhsBulwark, SHIELD_BASH_MAX_TARGETS } from "../../src/content/weapons/DinhsBulwark";
import { DragonDefender } from "../../src/content/equipment/DragonDefender";
import { ZombieAxe } from "../../src/content/weapons/ZombieAxe";
import { Wall } from "../../src/content/Wall";
import { AttackStyle, AttackStylesController } from "../../src/sdk/AttackStylesController";
import { Player } from "../../src/sdk/Player";
import { Random } from "../../src/sdk/Random";
import { TestNpc } from "../../src/sdk/testing/TestNpc";
import { TestRegion } from "../../src/sdk/testing/TestRegion";
import { World } from "../../src/sdk/World";

class SmallNpc extends TestNpc {
  override get size() { return 1; }
}

describe("Dinh's bulwark", () => {
  let region: TestRegion;
  let player: Player;
  let bulwark: DinhsBulwark;

  const add = (dx: number, dy: number, Type = SmallNpc as typeof TestNpc) => {
    const mob = new Type(region, { x: 20 + dx, y: 20 + dy }, {});
    region.mobs.push(mob);
    return mob;
  };
  /** The damage each NPC has on its way, in the order given. */
  const hits = (mobs: TestNpc[]) => mobs.map((mob) => mob.incomingProjectiles.map(({ damage }) => damage));

  beforeEach(() => {
    AttackStylesController.controller = new AttackStylesController();
    region = new TestRegion(40, 40);
    region.world = new World();
    region.world.getReadyTimer = 0;
    bulwark = new DinhsBulwark();
    player = new Player(region, { x: 20, y: 20 }, { equipment: { weapon: bulwark } });
    region.addPlayer(player);
    player.currentStats.specialAttack = 100;
  });
  afterEach(() => jest.restoreAllMocks());

  const bash = (target: TestNpc) => {
    player.setAggro(target);
    player.useSpecialAttack = true;
    return player.attack();
  };

  test("Shield Bash rolls each NPC in the area separately and spends its energy once", () => {
    const target = add(1, 0);
    const inside = [add(5, 5), add(-5, -5), add(0, 0)];
    const outside = [add(6, 0), add(-6, 0), add(0, 6), add(0, -6)];
    // Accuracy, then damage, for each in turn. The second roll of 1 is a miss.
    const rolls = [0, 0.99, 1, 0, 0.5, 0, 0];
    jest.spyOn(Random, "get").mockImplementation(() => rolls.shift());
    expect(bash(target)).toBe(true);
    expect(hits([target, ...inside])).toEqual([[17], [0], [9], [1]]);
    expect(hits(outside)).toEqual([[], [], [], []]);
    expect(player.currentStats.specialAttack).toBe(50);
    expect(player.xpDrops.filter(({ skill }) => skill === "attack").map(({ xp }) => xp)).toEqual([68, 36, 4]);
  });

  test("the area goes by a large NPC's south-west tile", () => {
    const target = add(1, 0);
    const [near, far] = [add(-5, 0, TestNpc), add(-6, 0, TestNpc)];
    bash(target);
    expect(hits([near, far]).map((landed) => landed.length)).toEqual([1, 0]);
  });

  test("a wall shields an NPC, but not one under the wielder", () => {
    const target = add(1, 0);
    const [hidden, under] = [add(0, 3), add(-1, 1, TestNpc)];
    region.addEntity(new Wall(region, { x: 20, y: 22 }));
    bash(target);
    expect(hits([hidden, under]).map((landed) => landed.length)).toEqual([0, 1]);
  });

  test("the clicked NPC counts first towards the cap, then the region's order", () => {
    const others = Array.from({ length: 11 }, (_, i) => add((i % 5) - 2, 2 + Math.floor(i / 5)));
    const target = add(1, 0);
    bash(target);
    expect(SHIELD_BASH_MAX_TARGETS).toBe(9);
    expect(hits([target, ...others]).map((landed) => landed.length)).toEqual([...Array(9).fill(1), 0, 0, 0]);
  });

  test("the special raises accuracy by 20% and leaves the maximum hit alone", () => {
    const target = add(1, 0);
    const bonuses = { attackStyle: "crush", effectivePrayers: {}, voidMultiplier: 1, gearMeleeMultiplier: 1, overallMultiplier: 1, styleBonus: 0 };
    const special = { ...bonuses, isSpecialAttack: true };
    // Effective level 99 + 3 + 8, crush bonus 124 + 64.
    expect(bulwark._attackRoll(player, target, bonuses)).toBe(20680);
    expect(bulwark._attackRoll(player, target, special)).toBe(24816);
    // Recorded with nothing else worn.
    expect([bonuses, special].map((b) => bulwark._maxHit(player, target, b))).toEqual([17, 17]);
  });

  // Logged at 118 Strength with Piety, as [maximum hit, strength, stab, slash, crush, ranged].
  test.each([
    [47, 104, 378, 434, 381, 420], [43, 102, 338, 364, 347, 376], [49, 104, 402, 429, 410, 462],
    [41, 96, 327, 384, 331, 372], [42, 100, 332, 358, 345, 368], [44, 96, 366, 422, 369, 408],
    [49, 101, 413, 436, 417, 476], [39, 98, 292, 288, 311, 324], [26, 44, 237, 234, 257, 272],
  ])("worn defence adds strength, for a maximum hit of %i", (maximum, meleeStrength, stab, slash, crush, range) => {
    const worn = { ...player.bonuses, defence: { stab, slash, crush, range, magic: 0 }, other: { ...player.bonuses.other, meleeStrength } };
    jest.spyOn(player, "bonuses", "get").mockReturnValue(worn);
    player.currentStats.strength = 118;
    const bonuses = { effectivePrayers: { strength: { name: "Piety" } }, voidMultiplier: 1, gearMeleeMultiplier: 1, overallMultiplier: 1 };
    expect(bulwark._maxHit(player, player, bonuses as never)).toBe(maximum);
  });

  test("Block refuses both attacks, explains why and spends nothing", () => {
    const target = add(1, 0);
    const message = jest.spyOn(player, "gameMessage");
    AttackStylesController.controller.setWeaponAttackStyle(bulwark, AttackStyle.DEFENSIVE);
    expect(bash(target)).toBe(false);
    player.useSpecialAttack = false;
    player.setAggro(target);
    expect(player.attack()).toBe(false);
    expect(message.mock.calls).toEqual([["Your bulwark gets in the way."], ["Your bulwark gets in the way."]]);
    expect([hits([target]), player.currentStats.specialAttack, player.aggro]).toEqual([[[]], 100, null]);
  });

  test("takes both hands, and stays in a full inventory", () => {
    const [axe, defender, food] = [new ZombieAxe(), new DragonDefender(), new ZombieAxe()];
    player.setUnitOptions({ equipment: { weapon: axe, offhand: defender }, inventory: [bulwark, ...Array(27).fill(food)] });
    bulwark.inventoryLeftClick(player);
    expect([player.equipment.weapon, player.equipment.offhand, player.inventory[0]]).toEqual([axe, defender, bulwark]);
    player.inventory[5] = null;
    bulwark.inventoryLeftClick(player);
    expect(player.equipment.weapon).toBe(bulwark);
    expect(player.equipment.offhand).toBeNull();
    expect([player.inventory[0], player.inventory[5]]).toEqual([axe, defender]);
  });
});
