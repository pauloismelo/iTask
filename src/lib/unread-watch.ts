// How the bell learns its number: by asking, on the same rhythm as an open board.
import { BUSY, IDLE, IDLE_AFTER, USE } from "./board-watch";

/** Said on the document when this screen read notifications, so the number is asked for at once. */
export const UNREAD_CHANGED = "itask:unread-changed";

/** Returns what stops the asking. */
export function watchUnread(counted: (unread: number) => void) {
  let used = Date.now();
  let failures = 0;
  let asking = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const idle = () => Date.now() - used >= IDLE_AFTER;

  function later() {
    clearTimeout(timer);
    if (stopped || document.hidden) return;
    const usual = idle() ? IDLE : BUSY;
    timer = setTimeout(ask, failures ? Math.min(BUSY * 2 ** failures, IDLE) : usual);
  }

  async function ask() {
    clearTimeout(timer);
    if (asking || stopped || document.hidden) return;
    asking = true;
    try {
      const response = await fetch("/api/notifications/unread", {
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (stopped) return;
      if (response.status === 401) return stop();
      if (!response.ok) throw new Error(`The check answered ${response.status}`);
      counted(((await response.json()) as { unread: number }).unread);
      failures = 0;
    } catch {
      failures++;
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
    void ask();
  }

  function stop() {
    stopped = true;
    clearTimeout(timer);
    for (const type of USE) document.removeEventListener(type, onUse, true);
    document.removeEventListener("visibilitychange", onVisibility);
    document.removeEventListener(UNREAD_CHANGED, ask);
  }

  for (const type of USE) document.addEventListener(type, onUse, true);
  document.addEventListener("visibilitychange", onVisibility);
  document.addEventListener(UNREAD_CHANGED, ask);
  later();

  return stop;
}
