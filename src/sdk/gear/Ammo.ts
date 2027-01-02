import { Equipment, EquipmentTypes } from "../Equipment";
import { Player } from "../Player";

export enum AmmoType {
  BLESSING = 0,
  AMMO = 1, // Temporary, can be broken down later. Only made this enum for the blessing distinction.
}

export class Ammo extends Equipment {
  get type(): EquipmentTypes {
    return EquipmentTypes.AMMO;
  }

  ammoType(): AmmoType {
    return AmmoType.AMMO;
  }

  /**
   * The slot this goes to when equipped. In recorded play with a quiver worn or carried, ammunition goes to the ammo
   * slot while that is free and to the quiver otherwise, and more of the same joins what a slot holds.
   */
  private slotFor(player: Player): "ammo" | "quiverAmmo" {
    const { ammo, quiverAmmo, cape } = player.equipment;
    const hasQuiver = cape?.holdsAmmo || player.inventory.some((item) => item instanceof Equipment && item.holdsAmmo);
    if (!hasQuiver || this.ammoType() === AmmoType.BLESSING) return "ammo";
    if (quiverAmmo?.itemName === this.itemName) return "quiverAmmo";
    return ammo && ammo.itemName !== this.itemName ? "quiverAmmo" : "ammo";
  }

  assignToPlayer(player: Player) {
    player.equipment[this.slotFor(player)] = this;
  }

  unassignToPlayer(player: Player) {
    player.equipment[player.equipment.quiverAmmo === this ? "quiverAmmo" : "ammo"] = null;
  }

  currentEquipment(player: Player): Equipment {
    return player.equipment[this.slotFor(player)];
  }
}
