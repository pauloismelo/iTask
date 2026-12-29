import { describe, expect, it } from "vitest";
import { heroLayout, settle } from "@/lib/hero-scene";

describe("heroLayout", () => {
  const cards = heroLayout(60, 5);

  it("is the same every time", () => {
    expect(heroLayout(60, 5)).toEqual(cards);
  });

  it("ends with every card in its status's column", () => {
    for (const card of cards) {
      expect(card.board.x).toBe(cards[card.column].board.x);
    }
    expect(new Set(cards.map((card) => card.board.x)).size).toBe(5);
  });

  it("stacks no two cards on the same spot of the board", () => {
    expect(new Set(cards.map(({ board }) => `${board.x}:${board.y}`)).size).toBe(60);
  });
});

describe("settle", () => {
  it.each([
    [0, 0],
    [-50, 0],
    [240, 0.5],
    [480, 1],
    [5000, 1],
  ])("after scrolling %i pixels of an 800 pixel hero gives %f", (scrolled, expected) => {
    expect(settle(scrolled, 800)).toBeCloseTo(expected);
  });

  it("stays scattered when the hero has no height yet", () => {
    expect(settle(100, 0)).toBe(0);
  });
});
