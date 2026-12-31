import { ImageLoader } from "../../sdk/utils/ImageLoader";
import InventImage from "../../assets/images/equipment/Blood_moon_chestplate.png";
import { ItemName } from "../../sdk/ItemName";
import { CACHE_ASSETS } from "../../assets/CacheAssets";
import { Chest } from "../../sdk/gear/Chest";

export class BloodMoonChestplate extends Chest {
  get cacheItemId(): number { return CACHE_ASSETS.items.bloodMoonChestplate.id; }
  inventorySprite: HTMLImageElement = ImageLoader.createImage(this.inventoryImage);

  get itemName(): ItemName {
    return ItemName.BLOOD_MOON_CHESTPLATE;
  }
  get weight(): number {
    return 5.443;
  }

  get inventoryImage() {
    return InventImage;
  }
  constructor() {
    super();
    this.bonuses = {
      attack: {
        stab: 0,
        slash: 0,
        crush: 0,
        magic: -15,
        range: -10,
      },
      defence: {
        stab: 60,
        slash: 80,
        crush: 80,
        magic: 40,
        range: 79,
      },
      other: {
        meleeStrength: 4,
        rangedStrength: 0,
        magicDamage: 0,
        prayer: 0,
      },
      targetSpecific: {
        undead: 0,
        slayer: 0,
      },
    };
  }
}
