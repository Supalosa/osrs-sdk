import type { UnitEquipment } from "./Unit";
import type { Mob } from "./Mob";
import type { Player } from "./Player";
import type { Projectile } from "./weapons/Projectile";

/** An attack an NPC launched at the player. */
export type TutorialAttack = {
  from: Projectile["from"];
  /** The projectile's attack style, such as "range", "magic" or "crush". */
  style: string;
  /** Whether the player's overhead prayer protected against it at launch. */
  blocked: boolean;
};

/** What the host supplies. The runner reads it and never rolls or changes anything. */
export interface TutorialHost {
  readonly player: Player;
  /** World ticks since the NPCs appeared. */
  readonly tick: number;
  /** The living NPC the setup gave this key. */
  npc(key: string): Mob | undefined;
}

export interface TutorialState extends TutorialHost {
  /** Launched at the player on the latest world tick. Attacks no prayer can block are left out. */
  readonly attacks: readonly TutorialAttack[];
  /** Damage that landed on the player on the latest world tick. */
  readonly damage: number;
  /** The side tab the player last opened while the current callout showed. */
  readonly openedTab: TutorialTab | null;
}

export type TutorialCondition = (state: TutorialState) => boolean;
/** Something the player has asked for, true as soon as they click, before the world acts on it. */
export type TutorialIntent = { intended: TutorialCondition };

export type TutorialTab = "combat" | "skills" | "inventory" | "equipment" | "prayer" | "magic";
export type TutorialTarget =
  | { kind: "tile"; x: number; y: number }
  | { kind: "npc"; key: string }
  | { kind: "item"; name: string }
  | { kind: "worn"; slot: keyof UnitEquipment }
  | { kind: "prayer"; name: string }
  | { kind: "tab"; tab: TutorialTab };

/** A target found in the world: NPCs as units, items as inventory slots. */
export type ResolvedTutorialTarget =
  | Exclude<TutorialTarget, { kind: "npc" } | { kind: "item" }>
  | { kind: "npc"; npc: Mob }
  | { kind: "item"; slot: number };

export type TutorialCallout = {
  /** Lets later callouts wait for this one with `after`. */
  id?: string;
  /**
   * When to show it, once per attempt: on a tick, or `delay` world ticks after `when` first holds.
   * `after` ignores `when` until that callout has closed, for whatever reason. Without `when`, the
   * next world tick counts.
   */
  at: { tick: number } | { after?: string; when?: TutorialCondition; delay?: number };
  /** Shown as is. A host may define tags for its client to draw, such as inline icons. */
  text: string;
  /** Where the card goes. "bottom", the default, covers the chatbox; use "top" when the player has to read it. */
  anchorPoint?: "bottom" | "top";
  highlight?: TutorialTarget[];
  /** Closes the callout once all hold. A pausing callout takes intents only, since the world is stopped. */
  doneWhen?: (TutorialIntent | TutorialCondition)[];
  /** Ask which key opens this tab. A client that lets players choose saves the next key they press. */
  asksKey?: TutorialTab;
  /** Stop the world while the callout shows. */
  pause?: boolean;
  /** Ticks until it closes by itself, paused or not. Defaults to 10; null waits for the player. */
  timeout?: number | null;
  /** Leave a pausing callout out for players who turned pausing off. */
  ifLive?: "skip";
  /** The last callout: it always pauses, waits for the player and cancels the rest. */
  end?: "pass" | "fail";
};

export type TutorialCard = {
  /** Names this showing. A dismissal carries it, so a late click cannot close the next card. */
  id: number;
  text: string;
  anchorPoint: "bottom" | "top";
  end?: "pass" | "fail";
  paused: boolean;
  asksKey?: TutorialTab;
  /** Ticks until it closes, or null. */
  ticksLeft: number | null;
  targets: ResolvedTutorialTarget[];
};

const DEFAULT_TIMEOUT = 10;
let nextCard = 1;

type Step = { callout: TutorialCallout; dueAt?: number; shown: boolean; closedAt?: number };

/**
 * Runs one attempt at a tutorial. Each frame the host calls `hold`, ticks the world only if it
 * returned false, and then calls `advance`.
 */
export class TutorialRunner {
  private readonly steps: Step[];
  private readonly state: TutorialState;
  private readonly seen = new WeakSet<Projectile>();
  private queue: Step[] = [];
  private current: { step: Step; id: number; ticksLeft: number | null } | null = null;
  private attacks: TutorialAttack[] = [];
  private damage = 0;
  private openedTab: TutorialTab | null = null;
  private now = 0;

  constructor(callouts: TutorialCallout[], private readonly host: TutorialHost, public pausing = true) {
    const ids = callouts.flatMap((callout) => callout.id ?? []);
    if (new Set(ids).size !== ids.length) throw new Error("Tutorial callouts share an id");
    for (const { at, pause, doneWhen, text } of callouts) {
      if ("after" in at && at.after !== undefined && !ids.includes(at.after))
        throw new Error(`Tutorial callout waits for an unknown id: ${at.after}`);
      if (pause && doneWhen?.some((condition) => typeof condition === "function"))
        throw new Error(`Tutorial callout pauses for something only a running world can do: ${text}`);
    }
    this.steps = callouts.map((callout) => ({ callout, shown: false }));
    const attacks = () => this.attacks, damage = () => this.damage, openedTab = () => this.openedTab;
    this.state = {
      get player() { return host.player; },
      get tick() { return host.tick; },
      npc: (key) => host.npc(key),
      get attacks() { return attacks(); },
      get damage() { return damage(); },
      get openedTab() { return openedTab(); },
    };
  }

  /** Close a finished callout and report whether the world should stay stopped this frame. */
  hold(): boolean {
    if (this.current) {
      const { step } = this.current;
      if (this.done(step.callout)) this.close();
      else if (this.current.ticksLeft !== null && --this.current.ticksLeft <= 0) this.close();
    }
    return this.paused;
  }

  /** Read what the world tick did and show the callouts it made due. */
  advance() {
    this.now++;
    this.observe();
    const due = this.steps.filter((step) => !step.shown && this.isDue(step));
    due.forEach((step) => { step.shown = true; });
    const end = due.find((step) => step.callout.end);
    if (end) {
      this.stop();
      this.show(end);
      return;
    }
    const shown = due.filter((step) => this.presentable(step));
    if (!shown.length) return;
    // The world only moves on while no pausing callout waits, so what is replaced is live advice gone stale.
    for (const step of [this.current?.step, ...this.queue]) if (step) step.closedAt = this.now;
    this.current = null;
    this.queue = shown;
    this.next();
  }

  /** The client opened a side tab, by key or click. */
  openTab(tab: TutorialTab) {
    if (this.current) this.openedTab = tab;
  }

  dismiss(id: number) {
    if (this.current?.id === id) this.close();
  }

  /** Drop the card and every callout still to come. */
  stop() {
    this.steps.forEach((step) => { step.shown = true; });
    this.queue = [];
    this.current = null;
  }

  get card(): TutorialCard | null {
    if (!this.current) return null;
    const { step: { callout }, id, ticksLeft } = this.current;
    const { text, anchorPoint = "bottom", end, asksKey } = callout;
    return { id, text, anchorPoint, end, asksKey, paused: this.paused, ticksLeft, targets: this.targets(callout) };
  }

  private get paused() {
    return [this.current?.step, ...this.queue].some((step) =>
      step && (step.callout.end || (step.callout.pause && this.pausing)));
  }

  private isDue(step: Step) {
    const { at } = step.callout;
    if ("tick" in at) return this.host.tick >= at.tick;
    if (step.dueAt === undefined) {
      if (at.after !== undefined) {
        const closedAt = this.steps.find((other) => other.callout.id === at.after)!.closedAt;
        if (closedAt === undefined || closedAt >= this.now) return false;
      }
      if (at.when && !at.when(this.state)) return false;
      step.dueAt = this.now + (at.delay ?? 0);
    }
    return this.now >= step.dueAt;
  }

  /** Whether there is anything to prompt. Otherwise the callout closes unseen. */
  private presentable(step: Step) {
    const { callout } = step;
    const missing = Boolean(callout.highlight?.length) && !this.targets(callout).length;
    if (missing) console.warn(`Tutorial callout skipped, none of its targets exist: ${callout.text}`);
    const live = callout.ifLive === "skip" && callout.pause && !this.pausing;
    if (!missing && !live && !this.done(callout)) return true;
    step.closedAt = this.now;
    return false;
  }

  private done({ doneWhen }: TutorialCallout) {
    return Boolean(doneWhen?.length) && doneWhen!.every((condition) =>
      (typeof condition === "function" ? condition : condition.intended)(this.state));
  }

  private show(step: Step) {
    const { timeout, end } = step.callout;
    this.openedTab = null;
    this.current = { step, id: nextCard++, ticksLeft: end ? null : timeout === undefined ? DEFAULT_TIMEOUT : timeout };
  }

  private next() {
    while (!this.current && this.queue.length) {
      const step = this.queue.shift()!;
      if (this.presentable(step)) this.show(step);
    }
  }

  private close() {
    this.current!.step.closedAt = this.now;
    this.openedTab = null;
    this.current = null;
    this.next();
  }

  private observe() {
    const { player } = this.host;
    this.attacks = [];
    this.damage = 0;
    for (const projectile of player.incomingProjectiles) {
      const { from, weapon, attackStyle: style, options } = projectile;
      if (projectile.remainingDelay === 0) this.damage += Math.max(0, projectile.damage);
      if (this.seen.has(projectile)) continue;
      this.seen.add(projectile);
      if (!weapon || from === player) continue;
      // Prayer checked on landing cannot be judged at launch.
      const blocked = options.checkPrayerAtHit || weapon.isBlockable(from, player, { attackStyle: style });
      this.attacks.push({ from, style, blocked });
    }
  }

  private targets({ highlight = [] }: TutorialCallout): ResolvedTutorialTarget[] {
    const { player } = this.host;
    return highlight.flatMap((target): ResolvedTutorialTarget[] => {
      if (target.kind === "npc") {
        const npc = this.host.npc(target.key);
        return npc ? [{ kind: "npc", npc }] : [];
      }
      if (target.kind === "item") {
        const slot = player.inventory.findIndex((item) => item?.itemName === target.name);
        return slot < 0 ? [] : [{ kind: "item", slot }];
      }
      if (target.kind === "worn") return player.equipment[target.slot] ? [target] : [];
      return [target];
    });
  }
}

// Targets to highlight.
export const tile = (x: number, y: number): TutorialTarget => ({ kind: "tile", x, y });
export const npc = (key: string): TutorialTarget => ({ kind: "npc", key });
/** The first inventory item with this name. */
export const item = (name: string): TutorialTarget => ({ kind: "item", name });
export const worn = (slot: keyof UnitEquipment): TutorialTarget => ({ kind: "worn", slot });
export const prayer = (name: string): TutorialTarget => ({ kind: "prayer", name });
export const tab = (name: TutorialTab): TutorialTarget => ({ kind: "tab", tab: name });

// Conditions on what the world did.
const at = (location: { x: number; y: number } | undefined, x: number, y: number) =>
  location?.x === x && location.y === y;
export const playerAt = (x: number, y: number): TutorialCondition => ({ player }) => at(player.location, x, y);
export const npcAt = (key: string, x: number, y: number): TutorialCondition => (state) =>
  at(state.npc(key)?.location, x, y);
export const attacked = (key: string): TutorialCondition => (state) =>
  state.attacks.some(({ from }) => from === state.npc(key));
/** Damage can roll 0 without prayer, so this checks the prayer itself. */
export const missedPrayer = (): TutorialCondition => ({ attacks }) => attacks.some(({ blocked }) => !blocked);
export const hurt = (): TutorialCondition => ({ damage }) => damage > 0;

// What the player has asked for. Undoing the click undoes it.
const queued = (player: Player, name: string) => {
  const found = player.prayerController.findPrayerByName(name);
  return found.nextActiveState ?? found.isActive;
};
export const prayerOn = (name: string): TutorialIntent => ({ intended: ({ player }) => queued(player, name) });
export const prayerOff = (name: string): TutorialIntent => ({ intended: ({ player }) => !queued(player, name) });
export const walkingTo = (x: number, y: number): TutorialIntent => ({
  intended: ({ player }) => at(player.destinationLocation ?? player.location, x, y),
});
/** The player opened this tab since the callout appeared. One that was already open does not count. */
export const tabOpened = (name: TutorialTab): TutorialIntent => ({ intended: ({ openedTab }) => openedTab === name });
