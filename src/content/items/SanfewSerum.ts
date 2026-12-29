import OneDose from "../../assets/images/potions/Sanfew_serum_1.png";
import TwoDose from "../../assets/images/potions/Sanfew_serum_2.png";
import ThreeDose from "../../assets/images/potions/Sanfew_serum_3.png";
import FourDose from "../../assets/images/potions/Sanfew_serum_4.png";
import Vial from "../../assets/images/potions/Vial.png";
import { CACHE_ASSETS } from "../../assets/CacheAssets";
import { ItemName } from "../../sdk/ItemName";
import { Player } from "../../sdk/Player";
import { Potion } from "../../sdk/gear/Potion";
import { ImageLoader } from "../../sdk/utils/ImageLoader";

const RESTORED = ["attack", "strength", "defence", "range", "magic", "prayer"] as const;
// Of 30 ticks each: six minutes.
const IMMUNITY_STEPS = 20;

/** Restores stats and prayer, turns venom into poison, and cures and prevents poison. */
export class SanfewSerum extends Potion {
  oneDose: HTMLImageElement = ImageLoader.createImage(OneDose);
  twoDose: HTMLImageElement = ImageLoader.createImage(TwoDose);
  threeDose: HTMLImageElement = ImageLoader.createImage(ThreeDose);
  fourDose: HTMLImageElement = ImageLoader.createImage(FourDose);

  get cacheItemId() {
    return CACHE_ASSETS.items.sanfewSerum.id;
  }

  constructor(doses = 4) {
    super();
    this.doses = doses;
    this.updateInventorySprite();
  }
  get inventoryImage() {
    if (this.doses === 4) {
      return FourDose;
    } else if (this.doses === 3) {
      return ThreeDose;
    } else if (this.doses === 2) {
      return TwoDose;
    } else if (this.doses === 1) {
      return OneDose;
    }
    return Vial;
  }
  get itemName(): ItemName {
    return ItemName.SANFEW_SERUM;
  }

  drink(player: Player) {
    super.drink(player);

    for (const stat of RESTORED) {
      const level = player.stats[stat];
      const restored = player.currentStats[stat] + Math.floor(level * 0.3) + 4;
      player.currentStats[stat] = Math.max(player.currentStats[stat], Math.min(level, restored));
    }
    player.poison.cure(IMMUNITY_STEPS);
  }

  updateInventorySprite() {
    if (this.doses === 4) {
      this.inventorySprite = this.fourDose;
    } else if (this.doses === 3) {
      this.inventorySprite = this.threeDose;
    } else if (this.doses === 2) {
      this.inventorySprite = this.twoDose;
    } else if (this.doses === 1) {
      this.inventorySprite = this.oneDose;
    } else {
      this.inventorySprite = this.vial;
    }
  }
}
