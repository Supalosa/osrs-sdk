"use strict";

import { AttackStyle, AttackStyleTypes } from "../../sdk/AttackStylesController";
import { AttackBonuses } from "../../sdk/gear/Weapon";
import { ItemName } from "../../sdk/ItemName";
import { PlayerAnimationIndices } from "../../sdk/rendering/GLTFAnimationConstants";
import { Unit } from "../../sdk/Unit";
import { Sound, SoundCache } from "../../sdk/utils/SoundCache";
import { RangedWeapon } from "../../sdk/weapons/RangedWeapon";

import TbowInventImage from "../../assets/images/weapons/twistedBow.png";
import { cacheSound } from "../../sdk/audio/CacheSoundEffects";
import { CACHE_ASSETS } from "../../assets/CacheAssets";
import { ArcProjectileMotionInterpolator, mergeProjectileOptions, ProjectileOptions } from "../../sdk/weapons/Projectile";

export class TwistedBow extends RangedWeapon {
  get cacheItemId(): number { return CACHE_ASSETS.items.twistedBow.id; }
  constructor(geno = false) {
    super({
      visuals: {
        spotAnim: { id: CACHE_ASSETS.spotAnims.dragonArrowProjectile.id },
        startCycleOffset: 41,
        verticalOffset: -0.75,
        motionInterpolator: new ArcProjectileMotionInterpolator(1),
      },
    });
    this.bonuses = {
      attack: {
        stab: 0,
        slash: 0,
        crush: 0,
        magic: 0,
        range: geno ? 10000 : 70,
      },
      defence: {
        stab: 0,
        slash: 0,
        crush: 0,
        magic: 0,
        range: 0,
      },
      other: {
        meleeStrength: 0,
        rangedStrength: geno ? 80 : 20,
        magicDamage: 0,
        prayer: 0,
      },
      targetSpecific: {
        undead: 0,
        slayer: 0,
      },
    };
    SoundCache.preload(this.attackSound.src);
  }

  override attack(from: Unit, to: Unit, bonuses: AttackBonuses = {}, options: ProjectileOptions = {}): boolean {
    // Traced from 136 shots at distances from 1 to 10. The arrow's flight is separate from its hit tick.
    return super.attack(from, to, bonuses, mergeProjectileOptions(options, {
      visuals: { endCycleOffset: 46 + 5 * this.projectileDistance(from, to) },
    }));
  }

  compatibleAmmo(): ItemName[] {
    return [ItemName.DRAGON_ARROWS, ItemName.SEEKING_DRAGON_ARROWS];
  }

  attackStyles() {
    return [AttackStyle.ACCURATE, AttackStyle.RAPID, AttackStyle.LONGRANGE];
  }

  attackStyleCategory(): AttackStyleTypes {
    return AttackStyleTypes.BOW;
  }

  defaultStyle(): AttackStyle {
    return AttackStyle.RAPID;
  }

  get attackSpeed() {
    if (this.attackStyle() === AttackStyle.LONGRANGE) {
      return 6;
    }
    return 5;
  }

  get attackSound() {
    return new Sound(cacheSound(CACHE_ASSETS.sounds.twistedBowAttack.id), 0.1);
  }

  get weight(): number {
    return 1.814;
  }

  get itemName(): ItemName {
    return ItemName.TWISTED_BOW;
  }

  get isTwoHander(): boolean {
    return true;
  }

  get attackRange() {
    return 10;
  }

  get inventoryImage() {
    return TbowInventImage;
  }

  _accuracyMultiplier(from: Unit, to: Unit, bonuses: AttackBonuses) {
    const magic = Math.min(Math.max(to.currentStats.magic, to.bonuses.attack.magic), 250);
    const multiplier = (140 + ((10 * 3 * magic) / 10 - 10) / 100 - Math.pow((3 * magic) / 10 - 100, 2) / 100) / 100;
    return Math.min(1.4, Math.max(0, multiplier));
  }

  _damageMultiplier(from: Unit, to: Unit, bonuses: AttackBonuses) {
    const magic = Math.min(Math.max(to.currentStats.magic, to.bonuses.attack.magic), 250);
    const multiplier = (250 + ((10 * 3 * magic) / 10 - 14) / 100 - Math.pow((3 * magic) / 10 - 140, 2) / 100) / 100;
    return Math.min(2.5, Math.max(0, multiplier));
  }

  get attackAnimationId() {
    return PlayerAnimationIndices.FireBow;
  }

  override get attackSpotAnim() {
    return { id: CACHE_ASSETS.spotAnims.dragonArrowAttack.id, height: 96 };
  }
}
