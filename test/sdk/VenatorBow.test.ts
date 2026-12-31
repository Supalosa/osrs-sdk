import { normalHitChance } from "../../src/sdk/gear/Weapon";
import { DizanasQuiver } from "../../src/content/equipment/DizanasQuiver";
import { DragonArrows } from "../../src/content/equipment/DragonArrows";
import { SeekingDragonArrows } from "../../src/content/equipment/SeekingDragonArrows";
import { CACHE_ASSETS } from "../../src/assets/CacheAssets";
import { VenatorBow } from "../../src/content/weapons/VenatorBow";
import {
  canVenatorBounce,
  getNextVenatorBounceTarget,
  getVenatorCenterTile,
} from "../../src/content/weapons/VenatorBounce";
import { AttackStylesController } from "../../src/sdk/AttackStylesController";
import { cacheSound } from "../../src/sdk/audio/CacheSoundEffects";
import { Player } from "../../src/sdk/Player";
import { Random } from "../../src/sdk/Random";
import { TestNpc } from "../../src/sdk/testing/TestNpc";
import { TestRegion } from "../../src/sdk/testing/TestRegion";

class OneTileNpc extends TestNpc {
  override get size() {
    return 1;
  }
}

describe("Venator bow", () => {
  let originalRandom = Random.randomFn;

  beforeEach(() => {
    originalRandom = Random.randomFn;
    AttackStylesController.controller = new AttackStylesController();
  });

  afterEach(() => {
    Random.setRandom(originalRandom);
  });

  test("charged quiver gives both bonuses only with compatible ammo and resets on gear changes", () => {
    const bow = new VenatorBow();
    const cape = new DizanasQuiver();
    for (const ammo of [new DragonArrows(), new SeekingDragonArrows()]) {
      cape.updateBonuses([bow, ammo]);
      expect([cape.bonuses.attack.range, cape.bonuses.other.rangedStrength]).toEqual([28, 4]);
      cape.updateBonuses([bow]);
      expect([cape.bonuses.attack.range, cape.bonuses.other.rangedStrength]).toEqual([18, 3]);
    }
  });

  test("ordinary player hits raise zero to one without rerolling or raising misses", () => {
    const region = new TestRegion(24, 24);
    const player = new Player(region, { x: 4, y: 7 });
    const target = new OneTileNpc(region, { x: 7, y: 7 }, {});
    const bow = new VenatorBow();
    const max = jest.spyOn(bow, "_maxHit").mockReturnValue(10);
    jest.spyOn(bow, "_hitChance").mockReturnValue(0.5);
    for (const roll of [0, 1, 2, 10]) {
      Random.setRandom(() => roll / 11);
      expect(bow._calculateHitDamage(player, target, {})).toBe(Math.max(1, roll));
    }
    Random.setRandom(() => 0.75);
    expect(bow._rollAttack(player, target, {})).toBe(0);
    Random.setRandom(() => 0);
    expect(bow._calculateHitDamage(target, player, {})).toBe(0);
    max.mockReturnValue(0);
    expect(bow._calculateHitDamage(player, target, {})).toBe(0);
  });

  test("seeking arrows raise accurate hits on all three shots and leave misses alone", () => {
    const region = new TestRegion(24, 24);
    const player = new Player(region, { x: 4, y: 7 });
    const a = new OneTileNpc(region, { x: 7, y: 7 }, {});
    const b = new OneTileNpc(region, { x: 8, y: 7 }, {});
    region.addPlayer(player);
    region.addMob(a);
    region.addMob(b);
    const bow = new VenatorBow();
    player.equipment.weapon = bow;
    player.equipment.ammo = new SeekingDragonArrows();
    player.equipmentChanged();
    Random.setRandom(() => 0);
    bow.attack(player, a, { attackStyle: "range" });
    expect(a.incomingProjectiles.map(p => p.damage)).toEqual([3, 3]);
    expect(b.incomingProjectiles[0].damage).toBe(3);
    Random.setRandom(() => 0.999999);
    bow.attack(player, a, { attackStyle: "range" });
    expect(b.incomingProjectiles[1].damage).toBe(0);
  });

  test("uses the north-east inner tile as the centre of a 4x4 NPC", () => {
    expect(getVenatorCenterTile(10, 20, 4)).toEqual([12, 18]);
    expect(getVenatorCenterTile(10, 20, 6)).toEqual([13, 17]);
    expect(getVenatorCenterTile(10, 20, 8)).toEqual([14, 16]);
    expect(() => getVenatorCenterTile(10, 20, 0)).toThrow("Unsupported NPC size 0");
    expect(canVenatorBounce(0, 0, 1, 0, -1, 4)).toBe(false);
    expect(canVenatorBounce(0, 0, 1, 0, 4, 4)).toBe(true);
  });

  test("applies both geometry constraints and centre-to-closest-tile LOS", () => {
    const checks: [[number, number], [number, number]][] = [];
    expect(canVenatorBounce(7, 11, 2, 8, 12, 4, (from, to) => {
      checks.push([from, to]);
      return true;
    })).toBe(true);
    expect(checks).toEqual([[[7, 11], [8, 11]]]);
    expect(canVenatorBounce(0, 0, 1, 2, 2, 1, () => false)).toBe(false);
    expect(canVenatorBounce(0, 0, 1, 3, 0, 1)).toBe(false);
  });

  test("selects by chunk grid priority and then most recent chunk entrant", () => {
    const region = new TestRegion(24, 24);
    const source = new OneTileNpc(region, { x: 7, y: 7 }, {});
    const currentChunkTarget = new OneTileNpc(region, { x: 6, y: 7 }, {});
    const olderEastTarget = new OneTileNpc(region, { x: 8, y: 7 }, {});
    const newerEastTarget = new OneTileNpc(region, { x: 8, y: 6 }, {});
    region.addMob(source);
    region.addMob(currentChunkTarget);
    region.addMob(olderEastTarget);
    region.addMob(newerEastTarget);

    expect(getNextVenatorBounceTarget(source)).toBe(newerEastTarget);
  });

  test.each([
    [2, "primary"], [1, "next in order"],
  ])("with %i Hitpoints left on the primary, a hit of one sends the second bounce to the %s", (hitpoint, last) => {
    const region = new TestRegion(24, 24);
    const player = new Player(region, { x: 4, y: 7 });
    const next = new OneTileNpc(region, { x: 8, y: 6 }, {});
    const primary = new OneTileNpc(region, { x: 8, y: 7 }, {});
    const first = new OneTileNpc(region, { x: 9, y: 7 }, {});
    [next, primary, first].forEach((mob) => region.addMob(mob));
    primary.currentStats.hitpoint = hitpoint;
    const bow = new VenatorBow();
    player.equipment.weapon = bow;
    Random.setRandom(() => 0);
    bow.attack(player, primary, { attackStyle: "range" });
    expect(first.incomingProjectiles).toHaveLength(1);
    expect(primary.incomingProjectiles).toHaveLength(last === "primary" ? 2 : 1);
    expect(next.incomingProjectiles).toHaveLength(last === "primary" ? 0 : 1);
  });

  test("measures flight to the nearest occupied tile of a large target", () => {
    const region = new TestRegion(24, 24);
    const player = new Player(region, { x: 16, y: 7 });
    const target = new TestNpc(region, { x: 9, y: 8 }, {});
    const bow = new VenatorBow();
    player.equipment.weapon = bow;
    bow.attack(player, target, { attackStyle: "range" });
    expect(target.incomingProjectiles[0].options.visuals.endCycleOffset).toBe(56);
  });

  test.each([
    [1, 48], [2, 50], [3, 52], [4, 54], [5, 56],
  ])("queues scaled hits and two ricochets at distance %i (impact cycle %i)", (distance, end) => {
    const region = new TestRegion(24, 24);
    const player = new Player(region, { x: 7 - distance, y: 7 });
    const primary = new OneTileNpc(region, { x: 7, y: 7 }, {});
    const third = new OneTileNpc(region, { x: 9, y: 7 }, {});
    const second = new OneTileNpc(region, { x: 8, y: 7 }, {});
    region.addPlayer(player);
    region.addMob(primary);
    // Within the east chunk, the later entrant is considered first.
    region.addMob(third);
    region.addMob(second);

    const bow = new VenatorBow();
    player.equipment.weapon = bow;
    let randomCall = 0;
    Random.setRandom(() => randomCall++ % 2 === 0 ? 0 : 0.999999);

    bow.attack(player, primary, { attackStyle: "range" });

    const primaryHit = primary.incomingProjectiles[0];
    const secondHit = second.incomingProjectiles[0];
    const thirdHit = third.incomingProjectiles[0];
    expect(primaryHit.remainingDelay).toBe(2);
    expect(secondHit.remainingDelay).toBe(2);
    expect(thirdHit.remainingDelay).toBe(3);
    expect(secondHit.damage).toBe(Math.floor(primaryHit.damage * 0.66));
    expect(thirdHit.damage).toBe(Math.floor(primaryHit.damage * 0.66));
    expect(secondHit.options.visuals.hidden).toBe(true);
    expect(thirdHit.options.visuals.hidden).toBe(true);
    expect(primaryHit.options.visuals.startCycleOffset).toBe(31);
    expect(primaryHit.options.visuals.endCycleOffset).toBe(end);
    expect(primaryHit.options.sound.src).toBe(cacheSound(CACHE_ASSETS.sounds.venatorBowAttack.id));
    expect(secondHit.options.sound.src).toBe(cacheSound(CACHE_ASSETS.sounds.venatorBowRicochetFirst.id));
    expect(thirdHit.options.sound.src).toBe(cacheSound(CACHE_ASSETS.sounds.venatorBowRicochetSecond.id));

    const visibleProjectiles = region.projectileGraphics.filter((graphic) => !graphic.projectile.options.visuals.hidden);
    expect(visibleProjectiles).toHaveLength(3);
    expect(visibleProjectiles.map((graphic) => graphic.projectile.options.visuals.spotAnim?.id)).toEqual([
      CACHE_ASSETS.spotAnims.venatorBowProjectile.id,
      CACHE_ASSETS.spotAnims.venatorBowRicochetProjectile.id,
      CACHE_ASSETS.spotAnims.venatorBowRicochetProjectile.id,
    ]);
    expect(visibleProjectiles[1].projectile.from).toBe(primary);
    expect(visibleProjectiles[1].projectile.to).toBe(second);
    expect(visibleProjectiles[1].projectile.options.visuals.startCycleOffset).toBe(end);
    expect(visibleProjectiles[1].projectile.options.visuals.endCycleOffset).toBe(end + 15);
    expect(visibleProjectiles[2].projectile.from).toBe(second);
    expect(visibleProjectiles[2].projectile.to).toBe(third);
    expect(visibleProjectiles[2].projectile.options.visuals.startCycleOffset).toBe(end + 15);
    expect(visibleProjectiles[2].projectile.options.visuals.endCycleOffset).toBe(end + 30);
    expect(player.spotAnims).toHaveLength(1);
  });
});

test("normal accuracy counts all inclusive rolls and excludes ties", () => {
  for (let atk = 0; atk <= 8; atk++) {
    for (let def = 0; def <= 8; def++) {
      let wins = 0;
      for (let a = 0; a <= atk; a++) for (let d = 0; d <= def; d++) if (a > d) wins++;
      expect(normalHitChance(atk, def)).toBeCloseTo(wins / ((atk + 1) * (def + 1)), 12);
    }
  }
  expect(normalHitChance(49274, 18706)).toBeCloseTo(0.8101674277016743, 12);
  expect(normalHitChance(-5, 0)).toBe(0);
  expect(normalHitChance(1, -4)).toBeCloseTo(5 / 6);
  expect(normalHitChance(-5, -4)).toBe(normalHitChance(2, 3));
});
