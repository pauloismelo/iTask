/**
 * What a typed field holds. `base` is the server's value that the person is editing from, and
 * `sent` what is being saved right now.
 */
export type Held = { text: string; base: string; sent?: string };

/** What the field becomes now that the server says `value`. Returns the same object if nothing does. */
export function adopt(held: Held, value: string): Held {
  if (held.base === value) return held;
  const untouched = held.sent === undefined && held.text.trim() === held.base.trim();
  return untouched || held.text.trim() === value ? { text: value, base: value } : held;
}

/** Someone else changed the value while this was being typed. Not said while saving. */
export const inConflict = (held: Held, value: string) => held.sent === undefined && held.base !== value;

export const typed = (held: Held, text: string): Held => ({ ...held, text });

export const start = (held: Held): Held => ({ ...held, sent: held.text });

export function finish(held: Held, saved: boolean): Held {
  const { text, base, sent } = held;
  return { text, base: saved && sent !== undefined ? sent.trim() : base };
}
