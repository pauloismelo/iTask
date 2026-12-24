// When an open board asks whether anything changed, and what it does with the answer.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchBoard } from "@/lib/board-watch";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;

let page: EventTarget & { hidden: boolean };
let answer: () => Response | Promise<Response>;
let asked: number;
const stamped = (stamp: string) => () => Response.json({ stamp });
const status = (code: number) => () => new Response(null, { status: code });
let open: string | undefined;
const events = {
  open: () => open,
  changed: vi.fn(async () => {}),
  closed: vi.fn(),
  gone: vi.fn(),
  signedOut: vi.fn(),
  paused: vi.fn(),
};
let watch: ReturnType<typeof watchBoard>;

const pass = (time: number) => vi.advanceTimersByTimeAsync(time);
const show = (visible: boolean) => {
  page.hidden = !visible;
  page.dispatchEvent(new Event("visibilitychange"));
};
const use = () => page.dispatchEvent(new Event("keydown"));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  page = Object.assign(new EventTarget(), { hidden: false });
  asked = 0;
  open = undefined;
  answer = stamped("a");
  vi.stubGlobal("document", page);
  vi.stubGlobal("fetch", async (address: string) => {
    expect(address).toBe(`/api/boards/b%2F1/changes${open ? `?ticket=${open}` : ""}`);
    asked++;
    return answer();
  });
  watch = watchBoard("b/1", "a", events);
});
afterEach(() => {
  watch.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("how often", () => {
  it("asks every 10 seconds while the page is in use", async () => {
    await pass(9 * SECOND);
    expect(asked).toBe(0);
    await pass(1 * SECOND);
    expect(asked).toBe(1);
    await pass(30 * SECOND);
    expect(asked).toBe(4);
  });

  it("asks every minute after 5 minutes without use, and at once when used again", async () => {
    await pass(5 * MINUTE);
    asked = 0;
    await pass(3 * MINUTE);
    expect(asked).toBe(3);

    asked = 0;
    use();
    await pass(0);
    expect(asked).toBe(1);
    await pass(10 * SECOND);
    expect(asked).toBe(2);
  });

  it("does not ask while hidden, and asks as soon as it is visible", async () => {
    show(false);
    await pass(10 * MINUTE);
    expect(asked).toBe(0);
    show(true);
    await pass(0);
    expect(asked).toBe(1);
  });

  it("stops when told to", async () => {
    watch.stop();
    show(true);
    use();
    await pass(MINUTE);
    expect(asked).toBe(0);
  });
});

describe("the answer", () => {
  it("reports a change only when the stamp differs from the one on screen", async () => {
    await pass(10 * SECOND);
    expect(events.changed).not.toHaveBeenCalled();

    answer = stamped("b");
    await pass(10 * SECOND);
    expect(events.changed).toHaveBeenCalledOnce();

    watch.rendered("b");
    await pass(10 * SECOND);
    expect(events.changed).toHaveBeenCalledOnce();
  });

  it.each([
    [404, "gone"],
    [401, "signedOut"],
  ] as const)("stops at %i", async (code, event) => {
    answer = status(code);
    await pass(10 * SECOND);
    expect(events[event]).toHaveBeenCalledOnce();
    await pass(MINUTE);
    expect(asked).toBe(1);
  });
});

describe("the ticket that is open", () => {
  it("is asked about, and reported when it is gone instead of drawing the screen again", async () => {
    open = "t1";
    answer = () => Response.json({ stamp: "b", open: false });
    await pass(10 * SECOND);
    expect(events.closed).toHaveBeenCalledExactlyOnceWith("t1");
    expect(events.changed).not.toHaveBeenCalled();

    // The table follows at once, with the panel closed.
    open = undefined;
    answer = stamped("b");
    await pass(1 * SECOND);
    expect(events.changed).toHaveBeenCalledOnce();
  });

  it("does not report one closed while the answer was on its way", async () => {
    open = "t1";
    answer = () => {
      open = undefined;
      return Response.json({ stamp: "a", open: false });
    };
    await pass(10 * SECOND);
    expect(events.closed).not.toHaveBeenCalled();
  });
});

describe("when it fails", () => {
  it("slows down, says so after a minute, and takes it back with the next answer", async () => {
    answer = status(500);
    await pass(50 * SECOND);
    // At 10, 20 and 40 seconds.
    expect(asked).toBe(3);
    expect(events.paused).not.toHaveBeenCalled();

    await pass(30 * SECOND);
    expect(events.paused.mock.calls).toEqual([[true]]);

    answer = stamped("a");
    await pass(MINUTE);
    expect(events.paused.mock.calls).toEqual([[true], [false]]);
  });

  it("counts an unreachable server and a failed reload the same", async () => {
    answer = () => Promise.reject(new TypeError("offline"));
    await pass(3 * MINUTE);
    expect(events.paused).toHaveBeenLastCalledWith(true);

    events.paused.mockClear();
    events.changed.mockRejectedValue(new Error("reload failed"));
    answer = stamped("b");
    await pass(3 * MINUTE);
    expect(events.paused).not.toHaveBeenCalled();
  });
});
