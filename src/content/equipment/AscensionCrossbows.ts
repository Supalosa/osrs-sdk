import { AttackStyle, AttackStyleTypes } from "../../sdk/AttackStylesController";
import { cacheSound } from "../../sdk/audio/CacheSoundEffects";
import type { AttackBonuses } from "../../sdk/gear/Weapon";
import { ItemName } from "../../sdk/ItemName";
import type { Player } from "../../sdk/Player";
import type { Unit } from "../../sdk/Unit";
import { Sound } from "../../sdk/utils/SoundCache";
import { ArcProjectileMotionInterpolator, mergeProjectileOptions, type ProjectileOptions } from "../../sdk/weapons/Projectile";
import { RangedWeapon } from "../../sdk/weapons/RangedWeapon";

// From OpenRS2 cache 2807, by name. They are not in CACHE_ASSETS, because the asset build's pinned cache is older
// and lacks them.
const READY = 15110;
const WALK = 15111;
const RUN = 15112;
// The "pvn" variants, for attacks on NPCs.
const FIRE_LEFT = 15114;
const FIRE_RIGHT = 15116;
const SHOT_SOUND = 12648;
const BOLT_TRAVEL = 27;
const DIAMOND_BOLT_TRAVEL = 4439;

// Whose next shot comes from the right. It belongs to the wielder, so items rebuilt from their IDs fire alike.
const rightNext = new WeakSet<Unit>();

/** One bolt for each attack, from the left and right crossbow in turn. The bolts' enchantments have no effect. */
export class AscensionCrossbows extends RangedWeapon {
  private fireAnimation = FIRE_LEFT;

  constructor() {
    // No shot is recorded. These cycles are the Twisted bow's traced ones.
    super({
      visuals: { startCycleOffset: 41, verticalOffset: -0.75, motionInterpolator: new ArcProjectileMotionInterpolator(1) },
    });
  }

  override get cacheItemId(): number {
    return 34681;
  }

  override get itemName(): ItemName {
    return ItemName.ASCENSION_CROSSBOWS;
  }

  override get weight(): number {
    return 6;
  }

  override setStats() {
    this.bonuses = {
      attack: { stab: 0, slash: 0, crush: 0, magic: 3, range: 34 },
      defence: { stab: -7, slash: -5, crush: 0, magic: 10, range: 0 },
      other: { meleeStrength: 0, rangedStrength: 0, magicDamage: 0, prayer: 0 },
      targetSpecific: { undead: 0, slayer: 0 },
    };
  }

  override get isTwoHander(): boolean {
    return true;
  }

  override inventoryLeftClick(player: Player) {
    // The clicked slot takes the old weapon, so the offhand needs another.
    if (player.equipment.weapon && player.equipment.offhand && !player.openInventorySlots().length) return;
    super.inventoryLeftClick(player);
  }

  /** Bolts of ammunition family 5 (item parameter 1562) up to tier 80 (1563). */
  override compatibleAmmo(): ItemName[] {
    return [
      ItemName.DIAMOND_ASCENSION_BOLTS_E,
      ItemName.RUBY_BOLTS_E,
      ItemName.DIAMOND_BOLTS_E,
    ];
  }

  override attackStyles() {
    return [AttackStyle.ACCURATE, AttackStyle.RAPID, AttackStyle.LONGRANGE];
  }

  override attackStyleCategory(): AttackStyleTypes {
    return AttackStyleTypes.CROSSBOW;
  }

  override defaultStyle(): AttackStyle {
    return AttackStyle.RAPID;
  }

  override get attackRange(): number {
    return this.attackStyle() === AttackStyle.LONGRANGE ? 8 : 6;
  }

  override get attackSpeed(): number {
    return this.attackStyle() === AttackStyle.RAPID ? 2 : 3;
  }

  override rollDamage(from: Unit, to: Unit, bonuses: AttackBonuses) {
    if (this.loadedAmmo(from)) super.rollDamage(from, to, bonuses);
    else this.damage = -1; // Nothing to fire.
  }

  override attack(from: Unit, to: Unit, bonuses: AttackBonuses = {}, options: ProjectileOptions = {}): boolean {
    const ammo = this.loadedAmmo(from)?.itemName;
    const fired = super.attack(from, to, bonuses, mergeProjectileOptions(options, {
      visuals: {
        spotAnim: { id: ammo === ItemName.DIAMOND_ASCENSION_BOLTS_E ? DIAMOND_BOLT_TRAVEL : BOLT_TRAVEL },
        endCycleOffset: 46 + 5 * this.projectileDistance(from, to),
      },
    }));
    if (!fired) return false;
    this.fireAnimation = rightNext.has(from) ? FIRE_RIGHT : FIRE_LEFT;
    if (!rightNext.delete(from)) rightNext.add(from);
    return true;
  }

  override get attackSound(): Sound {
    return new Sound(cacheSound(SHOT_SOUND), 0.1);
  }

  override get attackAnimationId(): number {
    return this.fireAnimation;
  }

  override get idleAnimationId(): number {
    return READY;
  }

  // The cache has one walk, so it also turns, steps back and sidesteps, as a recorded two-handed weapon's does.
  override get turnAnimationId(): number {
    return WALK;
  }

  override get walkAnimationId(): number {
    return WALK;
  }

  override get walkBackAnimationId(): number {
    return WALK;
  }

  override get strafeLeftAnimationId(): number {
    return WALK;
  }

  override get strafeRightAnimationId(): number {
    return WALK;
  }

  override get runAnimationId(): number {
    return RUN;
  }
}
