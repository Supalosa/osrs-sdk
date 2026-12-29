import type { Player } from "./Player";
import { Projectile } from "./weapons/Projectile";

const STEP_TICKS = 30;
const VENOM = 1000000;
const FIRST_VENOM_HIT = 6;
const MAX_VENOM_HIT = 20;
// A venom cure leaves this much poison behind.
const CURED_VENOM = 26;

/** The player's poison, venom or poison immunity. Only one is active at a time. */
export class Poison {
  /**
   * The state as the game's client reads it. 0 is none, below 0 is immunity,
   * above 0 is poison, and 1,000,000 plus the hits so far is venom.
   */
  value = 0;
  // Runs while value is not 0. A new dose or a cure does not restart it.
  private clock = 0;

  constructor(private readonly player: Player) {}

  get venomed() {
    return this.value >= VENOM;
  }

  /** Immunity to poison does not stop venom. */
  startVenom() {
    if (!this.venomed) this.value = VENOM;
  }

  /** Turn venom into poison, or cure poison and give immunity for this many steps. */
  cure(immunity: number) {
    this.value = this.venomed ? CURED_VENOM : Math.min(this.value, -immunity);
  }

  /** End poison and venom. Immunity stays. */
  clear() {
    this.value = Math.min(this.value, 0);
  }

  tick() {
    if (!this.value) this.clock = 0;
    else if (++this.clock % STEP_TICKS === 0) {
      if (this.value > 0) this.hit();
      this.value += this.venomed || this.value < 0 ? 1 : -1;
    }
  }

  private hit() {
    const damage = this.venomed
      ? Math.min(MAX_VENOM_HIT, FIRST_VENOM_HIT + 2 * (this.value - VENOM))
      : Math.ceil(this.value / 5);
    // From the player, so it does not count as an enemy hit. It lands next tick.
    this.player.addProjectile(new Projectile(null, damage, this.player, this.player, "venom", { visuals: { hidden: true } }));
  }
}
