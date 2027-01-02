import { AscensionCrossbows } from "../../src/content/equipment/AscensionCrossbows";
import { DiamondAscensionBoltsE } from "../../src/content/equipment/DiamondAscensionBoltsE";
import { DiamondBoltsE } from "../../src/content/equipment/DiamondBoltsE";
import { DizanasQuiver } from "../../src/content/equipment/DizanasQuiver";
import { DragonArrows } from "../../src/content/equipment/DragonArrows";
import { HolyBlessing } from "../../src/content/equipment/HolyBlessing";
import { InfernalCape } from "../../src/content/equipment/InfernalCape";
import { RuneCrossbow } from "../../src/content/equipment/RuneCrossbow";
import { SeekingDragonArrows } from "../../src/content/equipment/SeekingDragonArrows";
import { TwistedBow } from "../../src/content/weapons/TwistedBow";
import { AttackStyle, AttackStylesController } from "../../src/sdk/AttackStylesController";
import { Ammo } from "../../src/sdk/gear/Ammo";
import { Item } from "../../src/sdk/Item";
import { Player } from "../../src/sdk/Player";
import { Random } from "../../src/sdk/Random";
import { TestNpc } from "../../src/sdk/testing/TestNpc";
import { TestRegion } from "../../src/sdk/testing/TestRegion";
import { UnitEquipment } from "../../src/sdk/Unit";

const originalRandom = Random.randomFn;

beforeEach(() => {
  AttackStylesController.controller = new AttackStylesController();
});
afterEach(() => Random.setRandom(originalRandom));

function wielder(equipment: UnitEquipment, inventory: Item[] = []) {
  const region = new TestRegion(24, 24);
  const player = new Player(region, { x: 4, y: 7 });
  const target = new TestNpc(region, { x: 7, y: 7 }, {});
  region.addPlayer(player);
  region.addMob(target);
  player.setUnitOptions({ equipment, inventory: [...inventory, ...new Array(28 - inventory.length).fill(null)] });
  return { player, target };
}
const ranged = ({ bonuses }: Player) => [bonuses.attack.range, bonuses.other.rangedStrength];
const bolts = () => new DiamondAscensionBoltsE();

describe("ammunition slots", () => {
  test("the crossbows use bolts from either slot, with the quiver's charged bonus", () => {
    const expected = [34 + 28, 58 + 4];
    expect(ranged(wielder({ weapon: new AscensionCrossbows(), cape: new DizanasQuiver(), ammo: bolts() }).player)).toEqual(expected);
    for (const ammo of [null, new DragonArrows(), new HolyBlessing()]) {
      const { player, target } = wielder({ weapon: new AscensionCrossbows(), cape: new DizanasQuiver(), ammo, quiverAmmo: bolts() });
      expect(ranged(player)).toEqual(expected);
      expect(player.equipment.weapon.attack(player, target)).toBe(true);
    }
  });

  test("a quiver that is not worn supplies nothing", () => {
    const { player, target } = wielder({ weapon: new AscensionCrossbows(), cape: new InfernalCape(), ammo: new DragonArrows(), quiverAmmo: bolts() });
    expect(ranged(player)).toEqual([34 + 1, 0]);
    expect(player.equipment.weapon.attack(player, target)).toBe(false);
  });

  test("a bow beside bolts keeps its arrows and their minimum hit from either slot", () => {
    for (const slots of [
      { ammo: new SeekingDragonArrows(), quiverAmmo: bolts() },
      { ammo: bolts(), quiverAmmo: new SeekingDragonArrows() },
    ]) {
      const { player, target } = wielder({ weapon: new TwistedBow(), cape: new DizanasQuiver(), ...slots });
      expect(ranged(player)).toEqual([70 + 20 + 28, 20 + 60 + 4]);
      jest.spyOn(player.equipment.weapon, "_maxHit").mockReturnValue(10);
      Random.setRandom(() => 0);
      expect(player.equipment.weapon._calculateHitDamage(player, target, {})).toBe(3);
    }
  });

  test("equipped ammunition takes a free ammo slot, then the quiver, and no item is lost", () => {
    const quiver = new DizanasQuiver(), arrows = new DragonArrows(), loose = bolts(), plain = new DiamondBoltsE();
    const { player } = wielder({ weapon: new TwistedBow(), cape: quiver }, [arrows, loose, plain]);
    const slots = () => [player.equipment.ammo, player.equipment.quiverAmmo ?? null];
    arrows.inventoryLeftClick(player);
    expect(slots()).toEqual([arrows, null]);
    loose.inventoryLeftClick(player);
    expect(slots()).toEqual([arrows, loose]);
    expect(player.inventory.filter(Boolean)).toEqual([plain]);
    plain.inventoryLeftClick(player);
    expect(slots()).toEqual([arrows, plain]);
    expect(player.inventory.filter(Boolean)).toEqual([loose]);
    // Taking the quiver off leaves its ammunition in place, and carrying it is enough to add more.
    quiver.unequip(player);
    loose.inventoryLeftClick(player);
    expect(slots()).toEqual([arrows, loose]);
    loose.unequip(player);
    expect(slots()).toEqual([arrows, null]);
    expect(player.inventory).toContain(loose);
  });

  test("without a quiver, ammunition swaps in the ammo slot", () => {
    const arrows = new DragonArrows(), loose = bolts();
    const { player } = wielder({ ammo: arrows }, [loose]);
    loose.inventoryLeftClick(player);
    expect(player.equipment.ammo).toBe(loose);
    expect(player.equipment.quiverAmmo ?? null).toBeNull();
    expect(player.inventory[0]).toBe(arrows);
  });
});

describe("Ascension crossbows", () => {
  test("attack every two ticks on rapid and every three otherwise, two tiles further on longrange", () => {
    const weapon = new AscensionCrossbows();
    const style = jest.spyOn(weapon, "attackStyle");
    for (const [chosen, speed, range] of [[AttackStyle.RAPID, 2, 6], [AttackStyle.ACCURATE, 3, 6], [AttackStyle.LONGRANGE, 3, 8]] as const) {
      style.mockReturnValue(chosen);
      expect([weapon.attackSpeed, weapon.attackRange]).toEqual([speed, range]);
    }
  });

  test("fire one plain bolt an attack, alternating sides", () => {
    const { player, target } = wielder({ weapon: new AscensionCrossbows(), ammo: bolts() });
    const weapon = player.equipment.weapon;
    jest.spyOn(weapon, "_maxHit").mockReturnValue(10);
    const sides = [1, 2, 3].map(() => {
      expect(weapon.attack(player, target)).toBe(true);
      return weapon.attackAnimationId;
    });
    expect(sides).toEqual([15114, 15116, 15114]);
    expect(target.incomingProjectiles).toHaveLength(3);
    expect(target.incomingProjectiles.every(({ options }) => options.visuals.spotAnim.id === 4439)).toBe(true);
  });

  test("the enchantment never turns a miss into a hit, as the rune crossbow's does", () => {
    // Below every activation chance, but a miss.
    Random.setRandom(() => 0);
    for (const ammo of [bolts(), new DiamondBoltsE()] as Ammo[]) {
      const { player, target } = wielder({ weapon: new AscensionCrossbows(), ammo });
      const weapon = player.equipment.weapon;
      jest.spyOn(weapon, "_maxHit").mockReturnValue(10);
      jest.spyOn(weapon, "_hitChance").mockReturnValue(0);
      weapon.rollDamage(player, target, {});
      expect(weapon.damage).toBe(0);
    }
    const { player, target } = wielder({ weapon: new RuneCrossbow(), cape: new DizanasQuiver(), ammo: new DragonArrows(), quiverAmmo: new DiamondBoltsE() });
    jest.spyOn(player.equipment.weapon, "_maxHit").mockReturnValue(10);
    jest.spyOn(player.equipment.weapon, "_hitChance").mockReturnValue(0);
    player.equipment.weapon.rollDamage(player, target, {});
    expect(player.equipment.weapon.damage).toBe(1);
  });
});
