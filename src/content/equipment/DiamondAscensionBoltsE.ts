import { CACHE_ASSETS } from "../../assets/CacheAssets";
import { Ammo } from "../../sdk/gear/Ammo";
import { ItemName } from "../../sdk/ItemName";

/**
 * Enchanted diamond ascension bolts, whose effect is not implemented, so they fire as plain bolts. The ID is from
 * OpenRS2 cache 2807. It is not in CACHE_ASSETS, because the asset build's pinned cache is older and lacks it.
 */
export class DiamondAscensionBoltsE extends Ammo {
  override get cacheItemId(): number {
    return 34696;
  }

  override get itemName(): ItemName {
    return ItemName.DIAMOND_ASCENSION_BOLTS_E;
  }

  override get equipSoundId(): number {
    // Recorded for enchanted diamond dragon bolts. No recording equips these.
    return CACHE_ASSETS.sounds.equipFun.id;
  }

  override setStats() {
    this.bonuses = {
      attack: { stab: 0, slash: 0, crush: 0, magic: 0, range: 0 },
      defence: { stab: 0, slash: 0, crush: 0, magic: 0, range: 0 },
      other: { meleeStrength: 0, rangedStrength: 58, magicDamage: 0, prayer: 0 },
      targetSpecific: { undead: 0, slayer: 0 },
    };
  }
}
