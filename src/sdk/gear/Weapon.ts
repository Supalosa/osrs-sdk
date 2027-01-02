"use strict";

import { BasePrayer } from "../BasePrayer";
import { Unit, UnitTypes } from "../Unit";
import { ImageLoader } from "../utils/ImageLoader";
import { Equipment } from "../Equipment";
import type { Ammo } from "./Ammo";
import { Player } from "../Player";
import { mergeProjectileOptions, Projectile, ProjectileOptions } from "../weapons/Projectile";
import { find } from "lodash";
import { SetEffect, SetEffectTypes } from "../SetEffect";
import { ItemName } from "../ItemName";
import { AttackStylesController, AttackStyle, AttackStyleTypes } from "../AttackStylesController";
import { Random } from "../Random";
import { Sound } from "../utils/SoundCache";
import { PlayerAnimationIndices } from "../rendering/GLTFAnimationConstants";
import type { CacheRenderSpotAnim } from "../rendering/CacheRenderReference";
import { XpDrop } from "../XpDrop";

interface EffectivePrayers {
  magic?: BasePrayer;
  range?: BasePrayer;
  attack?: BasePrayer;
  strength?: BasePrayer;
  defence?: BasePrayer;
  overhead?: BasePrayer;
}

export interface AttackBonuses {
  styleBonus?: number;
  isAccurate?: boolean;
  // aggressive/controlled
  styleStrengthBonus?: number;
  voidMultiplier?: number;
  // these three multipliers are applied to the overall attack roll (think: slayer helmet)
  gearMeleeMultiplier?: number;
  gearMageMultiplier?: number;
  gearRangeMultiplier?: number;

  overallMultiplier?: number;
  attackStyle?: string;
  magicBaseSpellDamage?: number;
  effectivePrayers?: EffectivePrayers;
  isSpecialAttack?: boolean;
  /** Averaged damage only: the chance to hit, when another target's roll decides it. */
  hitChance?: number;
}

export class Weapon extends Equipment {
  /** Every attack deals its hit chance times its average hit, instead of rolling either. */
  static averagedDamage = false;

  damage: number;
  damageRoll: number;
  /** The most the last damage roll could be, or null without one: a miss, fixed damage or averaged damage. */
  maximumRoll: number | null = null;
  lastHitHit = false;
  override selected = false;
  override inventorySprite: HTMLImageElement = ImageLoader.createImage(this.inventoryImage);

  constructor(protected projectileOptions: ProjectileOptions = {}) {
    super();
  }

  attackStyles() {
    return [];
  }

  compatibleAmmo(): ItemName[] {
    return [];
  }

  /** The ammunition this weapon fires, from the ammo slot or a worn quiver. Null if neither holds any it can fire. */
  loadedAmmo(from: Unit): Ammo | null {
    const { ammo, cape, quiverAmmo } = from.equipment;
    const fires = (item?: Ammo) => item && this.compatibleAmmo().includes(item.itemName);
    if (fires(ammo)) return ammo;
    return cape?.holdsAmmo && fires(quiverAmmo) ? quiverAmmo : null;
  }

  attackStyleCategory(): AttackStyleTypes {
    return null;
  }

  defaultStyle(): AttackStyle {
    return AttackStyle.RAPID;
  }

  attackStyle() {
    return AttackStylesController.controller.getAttackStyleForType(this.attackStyleCategory(), this);
  }

  override assignToPlayer(player: Player) {
    player.equipment.weapon = this;
    player.interruptCombat();
  }

  override unassignToPlayer(player: Player) {
    player.equipment.weapon = null;
  }
  override currentEquipment(player: Player): Equipment {
    return player.equipment.weapon;
  }

  hasSpecialAttack(): boolean {
    return false;
  }
  get specialAttackAnimationId(): number | null {
    return this.attackAnimationId;
  }
  specialAttackDrain(): number {
    return 50;
  }

  specialAttack(from: Unit, to: Unit, bonuses: AttackBonuses = {}, options: ProjectileOptions = {}): boolean {
    // Override me
    return false;
  }

  override inventoryLeftClick(player: Player) {
    const currentWeapon = player.equipment.weapon || null;
    const currentOffhand = player.equipment.offhand || null;

    let openInventorySlots = player.openInventorySlots();
    openInventorySlots.unshift(player.inventory.indexOf(this));

    let neededInventorySlots = 0;
    if (this.isTwoHander && currentWeapon) {
      neededInventorySlots++;
    }
    if (this.isTwoHander && currentOffhand) {
      neededInventorySlots++;
    }
    if (currentWeapon) {
      neededInventorySlots--;
    }

    if (neededInventorySlots > openInventorySlots.length) {
      return;
    }
    this.assignToPlayer(player);
    if (currentWeapon) {
      player.inventory[openInventorySlots.shift()] = currentWeapon;
    } else {
      player.inventory[openInventorySlots.shift()] = null;
      openInventorySlots = player.openInventorySlots();
    }
    if (this.isTwoHander && currentOffhand) {
      player.inventory[openInventorySlots.shift()] = currentOffhand;
      player.equipment.offhand = null;
    }
    player.equipmentChanged();
    this.scheduleEquipmentSound();
  }

  cast(from: Unit, to: Unit) {
    // Override me
  }

  rollDamage(from: Unit, to: Unit, bonuses: AttackBonuses) {
    this.damageRoll = Math.floor(this._rollAttack(from, to, bonuses));
    this.damage = Math.min(this.damageRoll, to.currentStats.hitpoint);
  }

  calculateHitDelay(distance: number) {
    return 999;
  }

  getMaxDamageCap(bonuses: AttackBonuses): number {
    return 100;
  }

  // Return value: If the attack was performed or not. If the attack was not performed, do not reset timers.
  attack(from: Unit, to: Unit, bonuses: AttackBonuses = {}, options: ProjectileOptions = {}): boolean {
    this._calculatePrayerEffects(from, to, bonuses);
    bonuses.styleBonus = bonuses.styleBonus || 0;
    bonuses.voidMultiplier = bonuses.voidMultiplier || 1;
    bonuses.gearMeleeMultiplier = bonuses.gearMeleeMultiplier || 1;
    bonuses.gearMageMultiplier = bonuses.gearMageMultiplier || 1;
    bonuses.gearRangeMultiplier = bonuses.gearRangeMultiplier || 1;
    bonuses.overallMultiplier = bonuses.overallMultiplier || 1.0;

    this.maximumRoll = null;
    this.rollDamage(from, to, bonuses);

    if (this.damage === -1) {
      return false;
    }

    if (to.setEffects) {
      find(to.setEffects, (effect: typeof SetEffect) => {
        if (effect.effectName() === SetEffectTypes.JUSTICIAR) {
          const tosDefenceBonus = to.bonuses.defence[bonuses.attackStyle];
          if (tosDefenceBonus !== undefined) {
            // hack?
            const justiciarDamageReduction = Math.max(tosDefenceBonus / 3000, 0);
            this.damage -= Math.ceil(justiciarDamageReduction * this.damage);
          }
        }
      });
    }

    // Protection prayers
    if (this.isBlockable(from, to, bonuses)) {
      this.damage = 0;
    }

    // Restore only what the Hitpoints cap in rollDamage took off.
    const overkill = this.damage > 0 ? this.damageRoll - Math.min(this.damageRoll, to.currentStats.hitpoint) : 0;
    const rolledDamage = Math.floor(Math.max(Math.min(this.damage + overkill, this.getMaxDamageCap(bonuses)), 0));
    // sanitize damage output
    this.damage = Math.floor(
      Math.max(Math.min(to.currentStats.hitpoint, this.damage, this.getMaxDamageCap(bonuses)), 0),
    );

    if (to.equipment.ring && to.equipment.ring.itemName === ItemName.RING_OF_SUFFERING_I && this.damage > 0) {
      from.addProjectile(
        new Projectile(this, Math.floor(this.damage * 0.1) + 1, to, from, "recoil", {
          reduceDelay: 15,
          visuals: { hidden: true },
        }),
      );
    }

    this.grantXp(from, to);
    const modifiers = to.incomingAttackRollModifiers({ attacker: from, weapon: this, bonuses });
    this.registerProjectile(from, to, bonuses, mergeProjectileOptions(options, {
      rolledDamage,
      maxHit: rolledDamage === this.maximumRoll,
      consumeTargetMaxDamageRoll: modifiers.maxDamage && modifiers.consumeAfterDamage,
    }));
    const attackSpotAnim = this.attackSpotAnim;
    if (attackSpotAnim) {
      from.addSpotAnim({
        ...attackSpotAnim,
        channel: attackSpotAnim.channel ?? "weapon-attack",
        animation: attackSpotAnim.animation ?? this.attackAnimationId ?? undefined,
      });
    }
    return true;
  }

  _rollAttack(from: Unit, to: Unit, bonuses: AttackBonuses) {
    if (Weapon.averagedDamage) {
      this.lastHitHit = true;
      // A blocked hit must not use up the target's carried fraction.
      return this.isBlockable(from, to, bonuses) ? 0 : to.wholeDamage(this.averageDamage(from, to, bonuses));
    }
    this.lastHitHit = false;
    const modifiers = to.incomingAttackRollModifiers({ attacker: from, weapon: this, bonuses });
    const didHit = modifiers.guaranteedHit || Random.get() < this._hitChance(from, to, bonuses);
    return didHit ? this._calculateHitDamage(from, to, bonuses) + (modifiers.extraDamage ?? 0) : 0;
  }

  _calculateHitDamage(from: Unit, to: Unit, bonuses: AttackBonuses) {
    this.lastHitHit = true;
    const maximum = this.maximumRoll = this._maxHit(from, to, bonuses);
    if (to.incomingAttackRollModifiers({ attacker: from, weapon: this, bonuses }).maxDamage) {
      return maximum;
    }
    const rolled = Math.floor(Random.get() * (maximum + 1));
    // Raise low rolls only after the accuracy check. Keep zero-damage
    // spells and monster rolls unchanged, and leave mitigation to attack().
    return from.type === UnitTypes.PLAYER && maximum > 0 ? Math.max(this.minimumHit(from), rolled) : rolled;
  }

  /** The chance that an attack hits, including targets that are always hit. */
  protected hitChance(from: Unit, to: Unit, bonuses: AttackBonuses): number {
    if (bonuses.hitChance !== undefined) return bonuses.hitChance;
    const { guaranteedHit } = to.incomingAttackRollModifiers({ attacker: from, weapon: this, bonuses });
    return guaranteedHit ? 1 : this._hitChance(from, to, bonuses);
  }

  /** The mean of _rollAttack. */
  private averageDamage(from: Unit, to: Unit, bonuses: AttackBonuses): number {
    const { maxDamage, extraDamage = 0 } = to.incomingAttackRollModifiers({ attacker: from, weapon: this, bonuses });
    const maximum = this._maxHit(from, to, bonuses);
    let average = maximum;
    if (!maxDamage) {
      const minimum = from.type === UnitTypes.PLAYER && maximum > 0 ? this.minimumHit(from) : 0;
      const rolls = this.damageRolls(to);
      average = 0;
      for (let damage = 0; damage <= maximum; damage++) {
        const chance = ((damage + 1) / (maximum + 1)) ** rolls - (damage / (maximum + 1)) ** rolls;
        average += Math.max(minimum, damage) * chance;
      }
    }
    return this.hitChance(from, to, bonuses) * (average + extraDamage);
  }

  /** How many damage rolls an accurate hit keeps the highest of. */
  protected damageRolls(to: Unit): number {
    return 1;
  }

  protected minimumHit(from: Unit): number {
    return 1;
  }

  _attackRoll(from: Unit, to: Unit, bonuses: AttackBonuses) {
    return 0; // weapons implement this at the type tier
  }
  _defenceRoll(from: Unit, to: Unit, bonuses: AttackBonuses) {
    return 0; // weapons implement this at the type tier
  }
  /** The defender's own stance, not the attacker's: +3 defensive or longrange, +1 controlled. */
  protected _defenderStanceBonus(to: Unit) {
    const weapon = to.type === UnitTypes.PLAYER ? to.equipment.weapon : null;
    return weapon ? AttackStylesController.controller.getWeaponDefenceBonus(weapon.attackStyle()) : 0;
  }

  _maxHit(from: Unit, to: Unit, bonuses: AttackBonuses) {
    return 0; // weapons implement this at the type tier
  }

  _hitChance(from: Unit, to: Unit, bonuses: AttackBonuses) {
    const { defenceMultiplier = 1 } = to.incomingAttackRollModifiers({ attacker: from, weapon: this, bonuses });
    return normalHitChance(
      this._attackRoll(from, to, bonuses),
      this._defenceRoll(from, to, bonuses) * defenceMultiplier,
    );
  }

  isBlockable(from: Unit, to: Unit, bonuses: AttackBonuses): boolean {
    return false; // weapons implement this at the type tier
  }

  grantXp(from: Unit, to: Unit) {
    if (from.type === UnitTypes.PLAYER && this.damage > 0) {
      AttackStylesController.controller
        .getWeaponXpDrops(this.attackStyle(), this.damage, to.xpBonusMultiplier, this.attackStyleCategory())
        .forEach((xpDrop) => from.grantXp(xpDrop));
    }
  }

  _calculatePrayerEffects(from: Unit, to: Unit, bonuses: AttackBonuses) {
    // weapons implement this at the type tier
  }

  registerProjectile(from: Unit, to: Unit, bonuses: AttackBonuses, options: ProjectileOptions = {}) {
    to.addProjectile(
      new Projectile(this, this.damage, from, to, bonuses.attackStyle, mergeProjectileOptions(
        { sound: this.attackSound, hitSound: this.attackLandingSound, visuals: { model: this.projectileModel } },
        this.projectileOptions,
        options,
      )),
    );
  }

  get image(): HTMLImageElement {
    return null;
  }

  get attackRange(): number {
    return 0;
  }

  get attackSpeed(): number {
    return 10;
  }

  get aoe() {
    return [{ x: 0, y: 0 }];
  }

  // Returns true if this attack is an area-based attack that doesn't require line of sight to
  // the target (including if the target is underneath).
  get isAreaAttack() {
    return false;
  }

  // Returns true if this attack is a melee attack (and therefore cannot attack on corners).
  get isMeleeAttack() {
    return false;
  }

  get isTwoHander(): boolean {
    return false;
  }

  static isMeleeAttackStyle(style: string) {
    return style === "crush" || style === "slash" || style === "stab";
  }

  get attackSound(): Sound | null {
    // Override me
    return null;
  }

  get specialAttackSound(): Sound | null {
    return null;
  }

  get attackLandingSound(): Sound | null {
    return null;
  }

  get projectileModel(): string | null {
    return null;
  }

  // Poses are semantic indices, or cache sequence IDs for a weapon with its own.
  get idleAnimationId() {
    return PlayerAnimationIndices.Idle;
  }

  /** Cache sequence for turning on the spot, or null for the standard one. */
  get turnAnimationId(): number | null {
    return null;
  }

  get walkAnimationId() {
    return PlayerAnimationIndices.Walk;
  }

  get runAnimationId() {
    return PlayerAnimationIndices.Run;
  }

  get walkBackAnimationId() {
    return PlayerAnimationIndices.WalkBack;
  }

  get strafeLeftAnimationId() {
    return PlayerAnimationIndices.StrafeLeft;
  }

  get strafeRightAnimationId() {
    return PlayerAnimationIndices.StrafeRight;
  }

  /** Graphic attached to the wielder when an ordinary attack begins. */
  get attackSpotAnim(): CacheRenderSpotAnim | null {
    return null;
  }
}

// Rolls include zero, and ties go to the defender. Negative rolls use
// the signed-roll convention in Weird Gloop's BaseCalc.getNormalAccuracyRoll.
export function normalHitChance(attack: number, defence: number): number {
  if (attack < 0) attack = Math.min(0, attack + 2);
  if (defence < 0) defence = Math.min(0, defence + 2);
  if (attack < 0 && defence < 0) {
    [attack, defence] = [-defence, -attack];
  } else if (attack < 0) {
    return 0;
  } else if (defence < 0) {
    return 1 - 1 / ((1 - defence) * (attack + 1));
  }
  return attack > defence
    ? 1 - (defence + 2) / (2 * (attack + 1))
    : attack / (2 * (defence + 1));
}
