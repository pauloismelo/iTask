export const COLUMN_TYPES = ["TEXT", "NUMBER", "DATE", "PERSON", "TIMELINE"] as const;
export type ColumnType = (typeof COLUMN_TYPES)[number];
export const VALUE_TEXT_MAX = 1000;

export type Person = { id: string; name: string };
export type Timeline = { start: string; end: string };
/** A stored value: text, number and date are strings; dates are YYYY-MM-DD. */
export type CellValue = string | Person | Timeline;
