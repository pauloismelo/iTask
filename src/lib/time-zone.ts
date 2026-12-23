/** The IANA name, or null. Offsets and abbreviations are refused: they do not follow daylight saving time. */
export function parseTimeZone(value: string): string | null {
  if (value !== "UTC" && !/^[A-Za-z_]+\/[A-Za-z0-9_+\-/]+$/.test(value)) return null;
  try {
    const known = new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone;
    // Keep the name as written: Intl may answer with an older alias, such as Asia/Calcutta for Asia/Kolkata.
    return known.toLowerCase() === value.toLowerCase() ? known : value;
  } catch {
    return null;
  }
}
