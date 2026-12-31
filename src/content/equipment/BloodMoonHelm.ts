import { ImageLoader } from "../../sdk/utils/ImageLoader";
import InventImage from "../../assets/images/equipment/Blood_moon_helm.png";
import { ItemName } from "../../sdk/ItemName";
import { CACHE_ASSETS } from "../../assets/CacheAssets";
import { Helmet } from "../../sdk/gear/Helmet";

export class BloodMoonHelm extends Helmet {
  get cacheItemId(): number { return CACHE_ASSETS.items.bloodMoonHelm.id; }
  inventorySprite: HTMLImageElement = ImageLoader.createImage(this.inventoryImage);

  get itemName(): ItemName {
    return ItemName.BLOOD_MOON_HELM;
  }
  get weight(): number {
    return 1.0;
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
        magic: -6,
        range: -2,
      },
      defence: {
        stab: 20,
        slash: 31,
        crush: 34,
        magic: 7,
        range: 29,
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
