import InventoryImage from "../../assets/images/equipment/Dragon_claws.png";
import { AttackStyle, AttackStyleTypes } from "../../sdk/AttackStylesController";
import { AttackBonuses, Weapon } from "../../sdk/gear/Weapon";
import { ItemName } from "../../sdk/ItemName";
import { Random } from "../../sdk/Random";
import { Unit } from "../../sdk/Unit";
import { MeleeWeapon } from "../../sdk/weapons/MeleeWeapon";
import { ProjectileOptions } from "../../sdk/weapons/Projectile";
import { Sound, SoundCache } from "../../sdk/utils/SoundCache";
import { cacheSound } from "../../sdk/audio/CacheSoundEffects";
import { CACHE_ASSETS } from "../../assets/CacheAssets";

const NORMAL_ATTACK_SOUND_ID = CACHE_ASSETS.sounds.dragonClawsAttack.id;
const SPECIAL_ATTACK_SOUND_ID = CACHE_ASSETS.sounds.dragonClawsSpecialFirst.id;
const CLIENT_CYCLE_MS = 20;
const SPECIAL_ATTACK_SOUNDS = [
  { id: SPECIAL_ATTACK_SOUND_ID, delayCycles: 10 },
  { id: CACHE_ASSETS.sounds.dragonClawsSpecialSecond.id, delayCycles: 30 },
  { id: CACHE_ASSETS.sounds.dragonClawsSpecialThird.id, delayCycles: 42 },
  { id: CACHE_ASSETS.sounds.dragonClawsSpecialThird.id, delayCycles: 60 },
];
const SOUND_VOLUME = 0.1;

/** The lowest and highest damage of the first accurate hit. */
function damageRange(firstHit: number, maxHit: number): [number, number] {
  switch (firstHit) {
    case 0: return [maxHit / 2, maxHit - 1];
    case 1: return [(3 * maxHit) / 8, (7 * maxHit) / 8];
    case 2: return [maxHit / 4, (3 * maxHit) / 4];
    default: return [maxHit / 4, (5 * maxHit) / 4];
  }
}

/** All four hits, from which one was the first accurate one and its damage. */
function splitHits(firstHit: number, damage: number): number[] {
  const half = Math.floor(damage / 2);
  const quarter = Math.floor(half / 2);
  switch (firstHit) {
    case 0: return [damage, half, quarter, quarter + 1];
    case 1: return [0, damage, half, half + 1];
    case 2: return [0, 0, damage, damage + 1];
    default: return [0, 0, 0, damage];
  }
}

/** The mean of each of the four hits. */
function averageHits(hitChance: number, maxHit: number, maxDamage: boolean): number[] {
  // Four misses still deal two hits of 1 two thirds of the time, each hit being in half the patterns.
  const average = new Array(4).fill((1 - hitChance) ** 4 / 3);
  for (let firstHit = 0; firstHit < 4; firstHit++) {
    const [low, high] = damageRange(firstHit, maxHit).map((damage) => Math.max(0, Math.floor(damage)));
    const from = maxDamage ? high : low;
    const chance = ((1 - hitChance) ** firstHit * hitChance) / (high - from + 1);
    for (let damage = from; damage <= high; damage++) {
      splitHits(firstHit, damage).forEach((hit, i) => { average[i] += hit * chance; });
    }
  }
  return average;
}

export class DragonClaws extends MeleeWeapon {
  override get equipSoundId(): number {
    return CACHE_ASSETS.sounds.equipFun.id;
  }

  get cacheItemId(): number {
    return CACHE_ASSETS.items.dragonClaws.id;
  }

  constructor() {
    super();
    [NORMAL_ATTACK_SOUND_ID, ...SPECIAL_ATTACK_SOUNDS.map(({ id }) => id)].forEach(
      (id) => SoundCache.preload(cacheSound(id)),
    );
    this.bonuses = {
      attack: { stab: 41, slash: 57, crush: -4, magic: -4, range: 0 },
      defence: { stab: 13, slash: 26, crush: 7, magic: -4, range: 0 },
      other: { meleeStrength: 56, rangedStrength: 0, magicDamage: 0, prayer: 0 },
      targetSpecific: { undead: 0, slayer: 0 },
    };
  }

  get weight(): number {
    return 0.453;
  }

  attackStyles() {
    return [AttackStyle.ACCURATE, AttackStyle.AGGRESSIVESLASH, AttackStyle.STAB, AttackStyle.DEFENSIVE];
  }

  attackStyleCategory(): AttackStyleTypes {
    return AttackStyleTypes.SLASHSWORD;
  }

  defaultStyle(): AttackStyle {
    return AttackStyle.AGGRESSIVESLASH;
  }

  get itemName(): ItemName {
    return ItemName.DRAGON_CLAWS;
  }

  get attackRange(): number {
    return 1;
  }

  get attackSpeed(): number {
    return 4;
  }

  get inventoryImage() {
    return InventoryImage;
  }

  override get attackAnimationId(): number {
    return CACHE_ASSETS.playerAnimations.dragonClawsSlash.id;
  }

  override get specialAttackAnimationId(): number {
    return CACHE_ASSETS.playerAnimations.dragonClawsAttack.id;
  }

  override get idleAnimationId(): number {
    return CACHE_ASSETS.playerAnimations.idle.id;
  }

  hasSpecialAttack(): boolean {
    return true;
  }

  /** Slice and Dice: four accuracy rolls, then a linked four-hit damage split. */
  specialAttack(from: Unit, to: Unit, bonuses: AttackBonuses = {}, options: ProjectileOptions = {}): boolean {
    bonuses.attackStyle = "slash";
    bonuses.styleBonus = bonuses.styleBonus || 0;
    bonuses.voidMultiplier = bonuses.voidMultiplier || 1;
    bonuses.gearMeleeMultiplier = bonuses.gearMeleeMultiplier || 1;
    bonuses.overallMultiplier = bonuses.overallMultiplier || 1;
    this._calculatePrayerEffects(from, to, bonuses);

    const protectedFromMelee = this.isBlockable(from, to, bonuses);
    const rollModifiers = to.incomingAttackRollModifiers({ attacker: from, weapon: this, bonuses });
    let firstSuccessfulHit = -1;
    if (!protectedFromMelee && !Weapon.averagedDamage) {
      const hitChance = this._hitChance(from, to, bonuses);
      for (let hit = 0; hit < 4; hit++) {
        if (rollModifiers.guaranteedHit || Random.get() <= hitChance) {
          firstSuccessfulHit = hit;
          break;
        }
      }
    }

    const maxHit = this._maxHit(from, to, bonuses);
    const rollBetween = (minimum: number, maximum: number) => {
      const min = Math.max(0, Math.floor(minimum));
      const max = Math.max(min, Math.floor(maximum));
      return rollModifiers.maxDamage ? max : min + Math.floor(Random.get() * (max - min + 1));
    };

    let hits: number[];
    // Traced: each hit counts as a maximum by itself, when the highest roll would give it the same damage.
    let maximums: number[] = [];
    if (Weapon.averagedDamage) {
      hits = protectedFromMelee ? [0, 0, 0, 0]
        : averageHits(rollModifiers.guaranteedHit ? 1 : this._hitChance(from, to, bonuses), maxHit, rollModifiers.maxDamage)
          .map((average) => to.wholeDamage(average));
      firstSuccessfulHit = 0;
    } else if (firstSuccessfulHit >= 0) {
      const [low, high] = damageRange(firstSuccessfulHit, maxHit);
      hits = splitHits(firstSuccessfulHit, rollBetween(low, high));
      maximums = splitHits(firstSuccessfulHit, Math.floor(high));
    } else if (Random.get() < 2 / 3) {
      const patterns = [
        [1, 1, 0, 0],
        [0, 0, 1, 1],
        [1, 0, 1, 0],
        [0, 1, 0, 1],
      ];
      hits = patterns[Math.floor(Random.get() * patterns.length)];
    } else {
      hits = [0, 0, 0, 0];
    }

    hits.forEach((damage, hit) => {
      this.damageRoll = damage;
      this.damage = damage;
      this.grantXp(from, to);
      this.registerProjectile(from, to, bonuses, {
        ...options,
        maxHit: damage === maximums[hit],
        consumeTargetMaxDamageRoll: rollModifiers.maxDamage && rollModifiers.consumeAfterDamage,
        sound: null,
        setDelay: hit < 2 ? 1 : 2,
      });
    });
    SPECIAL_ATTACK_SOUNDS.forEach(({ id, delayCycles }) => {
      setTimeout(() => SoundCache.play(new Sound(cacheSound(id), SOUND_VOLUME)), delayCycles * CLIENT_CYCLE_MS);
    });
    this.lastHitHit = firstSuccessfulHit >= 0;
    return true;
  }

  get specialAttackSound() {
    return new Sound(cacheSound(SPECIAL_ATTACK_SOUND_ID), SOUND_VOLUME);
  }

  get attackSound() {
    return new Sound(cacheSound(NORMAL_ATTACK_SOUND_ID), SOUND_VOLUME);
  }
}
