import { MeleeWeapon } from "../../src/sdk/weapons/MeleeWeapon";
import { Unit, UnitTypes } from "../../src/sdk/Unit";
import type { AttackBonuses } from "../../src/sdk/gear/Weapon";

test("a player defends against melee with their own Defence level", () => {
  const mob = { type: UnitTypes.MOB, currentStats: { defence: 250 } } as unknown as Unit;
  const player = {
    type: UnitTypes.PLAYER,
    currentStats: { defence: 118 },
    bonuses: { defence: { crush: 279 } },
    equipment: {},
  } as unknown as Unit;
  const bonuses = { attackStyle: "crush", styleBonus: 0, effectivePrayers: {} } as unknown as AttackBonuses;
  // (118 + 8) x (279 + 64)
  expect(new MeleeWeapon()._defenceRoll(mob, player, bonuses)).toBe(43218);
});
