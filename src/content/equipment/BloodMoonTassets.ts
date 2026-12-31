import { ImageLoader } from "../../sdk/utils/ImageLoader";
import InventImage from "../../assets/images/equipment/Blood_moon_tassets.png";
import { ItemName } from "../../sdk/ItemName";
import { CACHE_ASSETS } from "../../assets/CacheAssets";
import { Legs } from "../../sdk/gear/Legs";

export class BloodMoonTassets extends Legs {
  get cacheItemId(): number { return CACHE_ASSETS.items.bloodMoonTassets.id; }
  inventorySprite: HTMLImageElement = ImageLoader.createImage(this.inventoryImage);

  get itemName(): ItemName {
    return ItemName.BLOOD_MOON_TASSETS;
  }
  get weight(): number {
    return 4.082;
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
        magic: -21,
        range: -7,
      },
      defence: {
        stab: 30,
        slash: 50,
        crush: 49,
        magic: 32,
        range: 46,
      },
      other: {
        meleeStrength: 2,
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
