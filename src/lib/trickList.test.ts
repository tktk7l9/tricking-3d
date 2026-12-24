import { describe, expect, it } from "vitest";
import { TRICKS } from "../tricks/catalog";
import { ratingOf } from "../tricks/ratings";
import { FULL_RANGE, NO_FILTER, SORT_LABEL, activeConditions, listTricks, withEnd, type TrickSort } from "./trickList";

const ids = (groups: ReturnType<typeof listTricks>) => groups.flatMap((g) => g.tricks.map((t) => t.id));

describe("listTricks: order", () => {
  it("lists every trick exactly once in every order", () => {
    const all = TRICKS.map((t) => t.id).sort();
    for (const sort of Object.keys(SORT_LABEL) as TrickSort[]) {
      expect(ids(listTricks(sort, NO_FILTER)).sort(), sort).toEqual(all);
    }
  });

  it("groups by category in catalogue order by default", () => {
    const groups = listTricks("category", NO_FILTER);
    expect(groups.map((g) => g.heading)).toEqual(["キック", "フリップ", "ツイスト", "トランジション", "パワームーブ"]);
    expect(groups[0].tricks).toEqual(TRICKS.filter((t) => t.category === "kick"));
  });

  it("puts the easiest or the hardest level first, the common tricks of a level before the rare ones", () => {
    const up = listTricks("difficulty-asc", NO_FILTER);
    expect(up.map((g) => g.heading)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `難易度 ${n}`));
    expect(listTricks("difficulty-desc", NO_FILTER).map((g) => g.heading)).toEqual(up.map((g) => g.heading).reverse());
    for (const [i, g] of up.entries()) {
      const rated = g.tricks.map((t) => ratingOf(t.id));
      expect(rated.every((r) => r.difficulty === i + 1)).toBe(true);
      expect(rated.map((r) => r.rarity)).toEqual(rated.map((r) => r.rarity).sort((a, b) => a - b));
    }
  });

  it("does the same for rarity, the easy tricks of a level first", () => {
    const down = listTricks("rarity-desc", NO_FILTER);
    expect(down.map((g) => g.heading)).toEqual(["レア度 ★5", "レア度 ★4", "レア度 ★3", "レア度 ★2", "レア度 ★1"]);
    expect(listTricks("rarity-asc", NO_FILTER)[0].heading).toBe("レア度 ★1");
    for (const g of down) {
      const levels = g.tricks.map((t) => ratingOf(t.id).difficulty);
      expect(levels).toEqual([...levels].sort((a, b) => a - b));
    }
  });
});

describe("listTricks: conditions", () => {
  it("keeps only the tricks that meet all of them, both ends of a range included", () => {
    const filter = { categories: new Set(["kick", "flip"] as const), difficulty: [3, 4], rarity: [1, 2] } as const;
    const expected = TRICKS.filter((t) => {
      const r = ratingOf(t.id);
      return (t.category === "kick" || t.category === "flip") && [3, 4].includes(r.difficulty) && r.rarity <= 2;
    });
    expect(expected.length).toBeGreaterThan(0);
    expect(ids(listTricks("category", filter)).sort()).toEqual(expected.map((t) => t.id).sort());
  });

  it("adds the search on top and leaves out headings with nothing under them", () => {
    const groups = listTricks("difficulty-asc", NO_FILTER, (t) => t.id === "scoot" || t.id === "quad-full");
    expect(groups.map((g) => g.heading)).toEqual(["難易度 1", "難易度 10"]);
    expect(listTricks("category", NO_FILTER, () => false)).toEqual([]);
  });

  it("counts the conditions that narrow the list", () => {
    expect(activeConditions(NO_FILTER)).toBe(0);
    expect(activeConditions({ ...NO_FILTER, categories: new Set(["twist"]) })).toBe(1);
    expect(activeConditions({ categories: new Set(["twist"]), difficulty: [1, 9], rarity: [2, 5] })).toBe(3);
  });

  it("moves the other end of a range along instead of letting the ends cross", () => {
    expect(withEnd(FULL_RANGE.difficulty, "min", 4)).toEqual([4, 10]);
    expect(withEnd([2, 5], "min", 7)).toEqual([7, 7]);
    expect(withEnd([4, 9], "max", 2)).toEqual([2, 2]);
  });
});
