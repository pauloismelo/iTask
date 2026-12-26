// How the bell keeps its number up to date, on the same rhythm as an open board.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNREAD_CHANGED, watchUnread } from "@/lib/unread-watch";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;

let page: EventTarget & { hidden: boolean };
let answer: () => Response;
let asked: number;
let stop: () => void;
const counted = vi.fn();

const pass = (time: number) => vi.advanceTimersByTimeAsync(time);
const show = (visible: boolean) => {
  page.hidden = !visible;
  page.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  page = Object.assign(new EventTarget(), { hidden: false });
  asked = 0;
  answer = () => Response.json({ unread: 3 });
  vi.stubGlobal("document", page);
  vi.stubGlobal("fetch", async (address: string) => {
    expect(address).toBe("/api/notifications/unread");
    asked++;
    return answer();
  });
  stop = watchUnread(counted);
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the bell's number", () => {
  it("is asked every 10 seconds, and every minute after 5 without use", async () => {
    await pass(9 * SECOND);
    expect(asked).toBe(0);
    await pass(SECOND);
    expect(counted).toHaveBeenCalledWith(3);

    await pass(5 * MINUTE);
    asked = 0;
    await pass(3 * MINUTE);
    expect(asked).toBe(3);
  });

  it("is not asked while the tab is hidden, and at once when it is seen again", async () => {
    show(false);
    await pass(5 * MINUTE);
    expect(asked).toBe(0);
    show(true);
    await pass(0);
    expect(asked).toBe(1);
  });

  it("is asked at once when something here was read", async () => {
    page.dispatchEvent(new Event(UNREAD_CHANGED));
    await pass(0);
    expect(asked).toBe(1);
  });

  it("goes on after a failure, more slowly, and stops once signed out", async () => {
    answer = () => new Response(null, { status: 500 });
    await pass(MINUTE);
    expect(asked).toBeLessThan(6);
    expect(counted).not.toHaveBeenCalled();

    answer = () => new Response(null, { status: 401 });
    await pass(2 * MINUTE);
    asked = 0;
    await pass(10 * MINUTE);
    expect(asked).toBe(0);
  });
});
