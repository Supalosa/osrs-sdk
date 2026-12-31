import { Shark } from "../../src/content/items/Shark";
import { Entity } from "../../src/sdk/Entity";
import { Player } from "../../src/sdk/Player";
import { Viewport } from "../../src/sdk/Viewport";
import { World } from "../../src/sdk/World";
import { TestNpc } from "../../src/sdk/testing/TestNpc";
import { TestRegion } from "../../src/sdk/testing/TestRegion";
import { Projectile } from "../../src/sdk/weapons/Projectile";
import { DelayedAction } from "../../src/sdk/DelayedAction";
import { Settings } from "../../src/sdk/Settings";

class DeathAnimationNpc extends TestNpc {
  override get deathAnimationId() { return 123; }
  override async playAnimation() { return Promise.resolve(); }
}

class OneTileMeleeNpc extends TestNpc {
  override get size() { return 1; }
  override get attackRange() { return 1; }
}

class ResettableRegion extends TestRegion {
  nextPlayerLocation = { x: 2, y: 2 };

  override initialiseRegion() {
    const player = new Player(this, { ...this.nextPlayerLocation });
    this.addPlayer(player);
    return { player };
  }
}

test("removing a ground item leaves identical items on its tile", () => {
  const region = new TestRegion(10, 10);
  const player = new Player(region, { x: 2, y: 2 });
  const sharks = [new Shark(), new Shark(), new Shark()];
  sharks.forEach((shark) => region.addGroundItem(player, shark, 2, 2));

  region.removeGroundItem(sharks[1], 2, 2);

  const left = region.groundItemsAtLocation(2, 2);
  expect(left).toHaveLength(2);
  expect(left[0]).toBe(sharks[0]);
  expect(left[1]).toBe(sharks[2]);
});

describe("region lifecycle", () => {
  test("reset clears stale tile collision flags before initialising the region", () => {
    const region = new ResettableRegion(10, 10);
    region.world = new World();
    Viewport.viewport = {
      reset: jest.fn(),
      setPlayer: jest.fn(),
    } as never;
    region.setTileCollisionFlags(7, 7, 1);

    region.reset(false);

    expect(region.hasTileCollisionFlags(7, 7, 1)).toBe(false);
    expect(region.hasTileCollisionFlags(2, 2, 1)).toBe(true);
  });

  test("removing a mob from newMobs works before it is promoted to mobs", () => {
    const region = new TestRegion(10, 10);
    region.world = new World();
    const mob = new TestNpc(region, { x: 5, y: 5 }, {});
    region.addMob(mob);

    expect(region.newMobs).toContain(mob);

    region.removeMob(mob);

    expect(region.newMobs).not.toContain(mob);
    expect(region.mobs).not.toContain(mob);
  });

  test("getRenderables returns region-owned projectile graphics", () => {
    const region = new TestRegion(10, 10);
    const entity = new Entity(region, { x: 1, y: 1 });
    const player = new Player(region, { x: 2, y: 2 });
    const mob = new TestNpc(region, { x: 5, y: 5 }, {});
    const queuedMob = new TestNpc(region, { x: 6, y: 6 }, {});
    const regionProjectile = new Projectile(null, 0, player, { x: 3, y: 3, z: 0 }, "range");
    const incomingProjectile = new Projectile(null, 0, mob, player, "range");

    region.addEntity(entity);
    region.addPlayer(player);
    region.mobs.push(mob);
    region.newMobs.push(queuedMob);
    region.addProjectile(regionProjectile);
    mob.addProjectile(incomingProjectile);

    const renderables = region.getRenderables();

    expect(renderables).toEqual(
      expect.arrayContaining([entity, player, mob, queuedMob, regionProjectile.graphic, incomingProjectile.graphic]),
    );
    expect(renderables).not.toEqual(expect.arrayContaining([regionProjectile, incomingProjectile]));
  });

  test("world cleanup still removes mobs whose death state has completed", () => {
    const region = new TestRegion(10, 10);
    const world = new World();
    const mob = new TestNpc(region, { x: 5, y: 5 }, {});
    region.addMob(mob);
    region.world = world;
    world.addRegion(region);
    mob.dying = 0;
    Viewport.viewport = { tick: jest.fn() } as never;

    world.tickRegion(region);

    expect(region.mobs).not.toContain(mob);
  });

  test("new mobs act after the mobs already in the region", () => {
    const region = new TestRegion(10, 10);
    const world = new World();
    region.world = world;
    world.addRegion(region);
    Viewport.viewport = { tick: jest.fn() } as never;
    const first = new TestNpc(region, { x: 2, y: 2 }, {});
    const second = new TestNpc(region, { x: 5, y: 5 }, {});
    region.addMob(first);
    world.tickRegion(region);
    region.addMob(second);
    world.tickRegion(region);

    expect(region.mobs).toEqual([first, second]);
  });

  test("a mob acting after a despawning mob takes its tile and keeps it claimed", () => {
    const region = new TestRegion(10, 10);
    const world = new World();
    region.world = world;
    world.addRegion(region);
    Viewport.viewport = { tick: jest.fn() } as never;
    const target = new Player(region, { x: 2, y: 5 });
    const leaving = new OneTileMeleeNpc(region, { x: 4, y: 5 }, {});
    const follower = new OneTileMeleeNpc(region, { x: 5, y: 5 }, { aggro: target });
    follower.stunned = 0;
    region.addMob(leaving);
    region.addMob(follower);
    leaving.dying = 2;

    world.tickRegion(region);
    expect(follower.location).toEqual({ x: 5, y: 5 });
    world.tickRegion(region);

    expect(region.mobs).toEqual([follower]);
    expect(follower.location).toEqual({ x: 4, y: 5 });
    expect(region.hasTileCollisionFlags(4, 5, 1)).toBe(true);
  });

  test("death animation completion only hides a mob and does not advance logical death", async () => {
    DelayedAction.reset();
    Settings.hideDeadNpcs = false;
    const region = new TestRegion(10, 10);
    region.world = new World();
    const mob = new DeathAnimationNpc(region, { x: 5, y: 5 }, {});

    mob.dead();
    expect(mob.dying).toBe(3);
    expect(mob.visible()).toBe(true);

    DelayedAction.tick();
    DelayedAction.tick();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(mob.deathAnimationFinished).toBe(true);
    expect(mob.visible()).toBe(false);
    expect(mob.dying).toBe(3);
    DelayedAction.reset();
  });

  test("optionally hides a mob for its entire logical death period", () => {
    const region = new TestRegion(10, 10);
    region.world = new World();
    const mob = new TestNpc(region, { x: 5, y: 5 }, {});

    Settings.hideDeadNpcs = false;
    mob.dead();
    expect(mob.visible()).toBe(true);

    Settings.hideDeadNpcs = true;
    expect(mob.visible()).toBe(false);
    Settings.hideDeadNpcs = false;
  });

  test("units de-aggro when their target dies", () => {
    const region = new TestRegion(10, 10);
    const target = new TestNpc(region, { x: 5, y: 5 }, {});
    const attacker = new TestNpc(region, { x: 4, y: 5 }, {});
    const queuedAttacker = new TestNpc(region, { x: 6, y: 5 }, {});
    region.mobs.push(target, attacker);
    region.newMobs.push(queuedAttacker);
    attacker.setAggro(target);
    queuedAttacker.setAggro(target);

    target.dead();

    expect(attacker.aggro).toBeNull();
    expect(queuedAttacker.aggro).toBeNull();
  });
});
