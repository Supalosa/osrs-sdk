import { ClickController } from "../../src/sdk/ClickController";
import { InputController } from "../../src/sdk/Input";
import { Player } from "../../src/sdk/Player";
import { Settings } from "../../src/sdk/Settings";
import { TestNpc } from "../../src/sdk/testing/TestNpc";
import { TestRegion } from "../../src/sdk/testing/TestRegion";
import { Trainer } from "../../src/sdk/Trainer";
import { Viewport } from "../../src/sdk/Viewport";
import { World } from "../../src/sdk/World";

describe("InputController client-tick inputs", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    Settings.inputDelay = 0;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test("does not expose an input to a world tick before a client tick samples it", () => {
    const controller = new InputController();
    const action = jest.fn();

    controller.queueClientAction(() => controller.queueAction(action));
    controller.onWorldTick();
    jest.runOnlyPendingTimers();
    controller.onWorldTick();

    expect(action).not.toHaveBeenCalled();

    controller.onClientTick();
    jest.runOnlyPendingTimers();
    controller.onWorldTick();

    expect(action).toHaveBeenCalledTimes(1);
  });

  test("applies latency after the client tick samples the input", () => {
    const controller = new InputController();
    const action = jest.fn();
    Settings.inputDelay = 80;

    controller.queueClientAction(() => controller.queueAction(action));
    controller.onClientTick();
    jest.advanceTimersByTime(79);
    controller.onWorldTick();
    expect(action).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    controller.onWorldTick();
    expect(action).toHaveBeenCalledTimes(1);
  });

  test("preserves the order of multiple client inputs", () => {
    const controller = new InputController();
    const actions: number[] = [];

    controller.queueClientAction(() => controller.queueAction(() => actions.push(1)));
    controller.queueClientAction(() => controller.queueAction(() => actions.push(2)));
    controller.onClientTick();
    jest.runOnlyPendingTimers();
    controller.onWorldTick();

    expect(actions).toEqual([1, 2]);
  });

  test("a click keeps the current action until its own action arrives", () => {
    Settings.inputDelay = 80;
    InputController.controller = new InputController();
    Viewport.viewport = {
      contextMenu: { cursorMovedTo: jest.fn(), setInactive: jest.fn() },
    } as never;
    const region = new TestRegion(20, 20);
    region.world = new World();
    const player = new Player(region, { x: 2, y: 2 });
    const [current, next] = [5, 10].map((x) => new TestNpc(region, { x, y: 5 }, {}));
    Trainer.setPlayer(player);
    player.setAggro(current);
    const clicks = new ClickController(Viewport.viewport);
    jest.spyOn(clicks as any, "getClickedOn")
      .mockReturnValue({ mobs: [next], players: [], groundItems: [], x: 10, y: 5 });
    jest.spyOn(clicks, "redClick").mockImplementation();

    clicks.clickDown({ button: 0 } as MouseEvent);
    InputController.controller.onWorldTick();
    expect(player.aggro).toBe(current);

    jest.advanceTimersByTime(80);
    InputController.controller.onWorldTick();
    expect(player.aggro).toBe(next);
  });
});
