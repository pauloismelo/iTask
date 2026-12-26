// How an open board learns of other people's changes. Screens use only this, so a push service
// could replace the asking without changing them.

export const BUSY = 10_000;
export const IDLE = 60_000;
export const IDLE_AFTER = 5 * 60_000;
const PAUSED_AFTER = 60_000;
const AFTER_CLOSING = 1_000;
export const USE = ["pointerdown", "pointermove", "keydown", "wheel", "scroll", "touchstart"] as const;

export type BoardEvents = {
  /** The ticket or subitem whose panel is open, if any. */
  open: () => string | undefined;
  /** The open one is not there for this person any more. Close its panel. */
  closed: (ticketId: string) => void;
  /** Something changed since the screen was drawn. Draw it again. */
  changed: () => Promise<void>;
  /** The board is not there for this person any more. */
  gone: () => void;
  signedOut: () => void;
  /** No answer for a minute, or an answer again. */
  paused: (paused: boolean) => void;
};

export function watchBoard(boardId: string, stamp: string, events: BoardEvents) {
  let shown = stamp;
  let used = Date.now();
  let answered = Date.now();
  let failures = 0;
  let paused = false;
  let asking = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let soon = false;

  const idle = () => Date.now() - used >= IDLE_AFTER;

  function say(value: boolean) {
    if (paused === value) return;
    paused = value;
    events.paused(value);
  }

  function later() {
    clearTimeout(timer);
    if (stopped || document.hidden) return;
    const usual = idle() ? IDLE : BUSY;
    const wait = failures ? Math.min(BUSY * 2 ** (failures - 1), IDLE) : soon ? AFTER_CLOSING : usual;
    soon = false;
    timer = setTimeout(ask, wait);
  }

  async function ask() {
    clearTimeout(timer);
    if (asking || stopped || document.hidden) return;
    asking = true;
    try {
      const open = events.open();
      const query = open ? `?ticket=${encodeURIComponent(open)}` : "";
      const response = await fetch(`/api/boards/${encodeURIComponent(boardId)}/changes${query}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (stopped) return;
      if (response.status === 401 || response.status === 404) {
        stop();
        return response.status === 401 ? events.signedOut() : events.gone();
      }
      if (!response.ok) throw new Error(`The check answered ${response.status}`);
      const answer = (await response.json()) as { stamp: string; open?: boolean };
      if (open && answer.open === false) {
        // Drawing the screen now would ask for the missing ticket, so it waits for the panel to close.
        if (events.open() === open) events.closed(open);
        soon = true;
      } else if (answer.stamp !== shown) await events.changed();
      failures = 0;
      answered = Date.now();
      say(false);
    } catch {
      failures++;
      if (Date.now() - answered >= PAUSED_AFTER) say(true);
    } finally {
      asking = false;
      later();
    }
  }

  function onUse() {
    const was = idle();
    used = Date.now();
    if (was) void ask();
  }

  function onVisibility() {
    if (document.hidden) return clearTimeout(timer);
    used = Date.now();
    // Time spent hidden is not time without an answer.
    answered = Date.now();
    void ask();
  }

  function stop() {
    stopped = true;
    clearTimeout(timer);
    for (const type of USE) document.removeEventListener(type, onUse, true);
    document.removeEventListener("visibilitychange", onVisibility);
  }

  // Captured, so that scrolling inside the table or the panel counts too.
  for (const type of USE) document.addEventListener(type, onUse, true);
  document.addEventListener("visibilitychange", onVisibility);
  later();

  return {
    /** The stamp of what is on screen now, after it was drawn again for any reason. */
    rendered(next: string) {
      shown = next;
    },
    stop,
  };
}
