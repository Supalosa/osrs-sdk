import { ImageLoader } from "../../sdk/utils/ImageLoader";
import InventImage from "../../assets/images/equipment/Neitiznot_faceguard.png";
import { ItemName } from "../../sdk/ItemName";
import { CACHE_ASSETS } from "../../assets/CacheAssets";
import { Helmet } from "../../sdk/gear/Helmet";

export class NeitiznotFaceguard extends Helmet {
  get cacheItemId(): number { return CACHE_ASSETS.items.neitiznotFaceguard.id; }
  inventorySprite: HTMLImageElement = ImageLoader.createImage(this.inventoryImage);

  get itemName(): ItemName {
    return ItemName.NEITIZNOT_FACEGUARD;
  }
  get weight(): number {
    return 2.721;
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
        magic: 0,
        range: 0,
      },
      defence: {
        stab: 36,
        slash: 34,
        crush: 38,
        magic: 3,
        range: 34,
      },
      other: {
        meleeStrength: 6,
        rangedStrength: 0,
        magicDamage: 0,
        prayer: 3,
      },
      targetSpecific: {
        undead: 0,
        slayer: 0,
      },
    };
  }
}
