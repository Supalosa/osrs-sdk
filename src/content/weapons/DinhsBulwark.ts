import { CACHE_ASSETS } from "../../assets/CacheAssets";
import { AttackStyle, AttackStyleTypes } from "../../sdk/AttackStylesController";
import { cacheSound } from "../../sdk/audio/CacheSoundEffects";
import { Collision } from "../../sdk/Collision";
import { AttackBonuses } from "../../sdk/gear/Weapon";
import { ItemName } from "../../sdk/ItemName";
import { LineOfSight } from "../../sdk/LineOfSight";
import { Player } from "../../sdk/Player";
import { PlayerAnimationIndices } from "../../sdk/rendering/GLTFAnimationConstants";
import { Unit, UnitTypes } from "../../sdk/Unit";
import { Sound } from "../../sdk/utils/SoundCache";
import { MeleeWeapon } from "../../sdk/weapons/MeleeWeapon";
import { ProjectileOptions } from "../../sdk/weapons/Projectile";

/** How far Shield Bash reaches from the wielder to a target's south-west tile, on each axis. */
export const SHIELD_BASH_RADIUS = 5;
/** The most targets one Shield Bash hits, counting the one attacked. */
export const SHIELD_BASH_MAX_TARGETS = 9;
/** Shield Bash's "20% increased accuracy". */
export const SHIELD_BASH_ACCURACY = 1.2;

/**
 * Melee strength the bulwark adds for the wielder's worn defence: one for every 12 points that the stab, slash, crush
 * and ranged bonuses total beyond 1256. Fitted to logged maximum hits, which allow any threshold from 1255 to 1259.
 */
export function bulwarkStrength({ stab, slash, crush, range }: { stab: number; slash: number; crush: number; range: number }) {
  return Math.max(0, Math.floor((stab + slash + crush + range - 1256) / 12));
}

export class DinhsBulwark extends MeleeWeapon {
  override get equipSoundId(): number {
    return CACHE_ASSETS.sounds.equipShield.id;
  }

  override get cacheItemId(): number {
    return CACHE_ASSETS.items.dinhsBulwark.id;
  }

  override get itemName(): ItemName {
    return ItemName.DINHS_BULWARK;
  }

  override get weight(): number {
    return 30;
  }

  override setStats() {
    this.bonuses = {
      attack: { stab: 0, slash: 0, crush: 124, magic: 0, range: 0 },
      defence: { stab: 106, slash: 109, crush: 109, magic: -10, range: 148 },
      other: { meleeStrength: 38, rangedStrength: 0, magicDamage: 0, prayer: 0 },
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

  /** Pummel, and Block, which cannot attack. */
  override attackStyles() {
    return [AttackStyle.ACCURATE, AttackStyle.DEFENSIVE];
  }

  override attackStyleCategory(): AttackStyleTypes {
    return AttackStyleTypes.BULWARK;
  }

  override defaultStyle(): AttackStyle {
    return AttackStyle.ACCURATE;
  }

  override get attackRange(): number {
    return 1;
  }

  override get attackSpeed(): number {
    return 5;
  }

  override hasSpecialAttack(): boolean {
    return true;
  }

  override specialAttackDrain(): number {
    return 50;
  }

  /** Block stops the attack before anything is rolled or spent. */
  private refuses(from: Unit) {
    if (from.type !== UnitTypes.PLAYER || this.attackStyle() !== AttackStyle.DEFENSIVE) return false;
    (from as Player).gameMessage("Your bulwark gets in the way.");
    (from as Player).interruptCombat();
    return true;
  }

  override attack(from: Unit, to: Unit, bonuses: AttackBonuses = {}, options: ProjectileOptions = {}): boolean {
    if (this.refuses(from)) return false;
    return super.attack(from, to, { ...bonuses, attackStyle: "crush" }, options);
  }

  /** Shield Bash: the target, then others around the wielder in the region's order. Each is rolled separately. */
  override specialAttack(from: Unit, to: Unit, bonuses: AttackBonuses = {}, options: ProjectileOptions = {}): boolean {
    if (this.refuses(from)) return false;
    const others = from.region.mobs.filter((mob) => mob !== to && this.reaches(from, mob));
    [to, ...others].slice(0, SHIELD_BASH_MAX_TARGETS).forEach((target, index) => {
      super.attack(from, target, { ...bonuses, attackStyle: "crush", isSpecialAttack: true }, {
        ...options,
        sound: index === 0 ? this.specialAttackSound : null,
      });
    });
    from.addSpotAnim({
      channel: "weapon-attack",
      id: CACHE_ASSETS.spotAnims.dinhsBulwarkGlow.id,
      animation: this.specialAttackAnimationId,
    });
    return true;
  }

  /** The area goes by the target's south-west tile, and line of sight by its nearest one. */
  private reaches(from: Unit, mob: Unit & { canBeAttacked(): boolean; visible(): boolean }) {
    const { x, y } = from.location;
    return (
      Math.abs(mob.location.x - x) <= SHIELD_BASH_RADIUS &&
      Math.abs(mob.location.y - y) <= SHIELD_BASH_RADIUS &&
      !mob.isDying() && mob.canBeAttacked() && mob.visible() &&
      (Collision.collisionMath(x, y, 1, mob.location.x, mob.location.y, mob.size) ||
        LineOfSight.playerHasLineOfSightOfMob(from.region, x, y, mob, SHIELD_BASH_RADIUS))
    );
  }

  override _attackLevel(from: Unit, to: Unit, bonuses: AttackBonuses) {
    return super._attackLevel(from, to, { ...bonuses, styleBonus: from.type === UnitTypes.PLAYER ? 3 : 0 });
  }

  override _attackRoll(from: Unit, to: Unit, bonuses: AttackBonuses) {
    const roll = super._attackRoll(from, to, bonuses);
    return bonuses.isSpecialAttack ? Math.floor(roll * SHIELD_BASH_ACCURACY) : roll;
  }

  protected override _meleeStrengthBonus(from: Unit) {
    return super._meleeStrengthBonus(from) + bulwarkStrength(from.bonuses.defence);
  }

  override get attackAnimationId() {
    return PlayerAnimationIndices.DinhsBulwarkBash;
  }

  override get idleAnimationId() {
    return PlayerAnimationIndices.DinhsBulwarkIdle;
  }

  override get walkAnimationId() {
    return PlayerAnimationIndices.DinhsBulwarkWalk;
  }

  override get walkBackAnimationId() {
    return PlayerAnimationIndices.DinhsBulwarkWalk;
  }

  override get strafeLeftAnimationId() {
    return PlayerAnimationIndices.DinhsBulwarkWalk;
  }

  override get strafeRightAnimationId() {
    return PlayerAnimationIndices.DinhsBulwarkWalk;
  }

  override get runAnimationId() {
    return PlayerAnimationIndices.DinhsBulwarkRun;
  }

  override get attackSound() {
    return new Sound(cacheSound(CACHE_ASSETS.sounds.dinhsBulwarkAttack.id), 0.1);
  }

  override get specialAttackSound() {
    return this.attackSound;
  }
}
