export const BOARD_COLORS = ["slate", "gray", "blue", "green", "amber", "red", "purple", "pink"] as const;
export type BoardColor = (typeof BOARD_COLORS)[number];

/** Written out in full so the styles are generated. */
export const SWATCH: Record<BoardColor, string> = {
  slate: "bg-slate-500",
  gray: "bg-gray-400",
  blue: "bg-blue-500",
  green: "bg-green-600",
  amber: "bg-amber-500",
  red: "bg-red-500",
  purple: "bg-purple-500",
  pink: "bg-pink-500",
};

export const MEANINGS = ["NEW", "IN_PROGRESS", "WAITING", "RESOLVED", "CLOSED"] as const;
export type Meaning = (typeof MEANINGS)[number];
