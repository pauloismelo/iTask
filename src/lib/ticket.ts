export const PRIORITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const TITLE_MAX = 200;
export const DESCRIPTION_MAX = 10_000;
