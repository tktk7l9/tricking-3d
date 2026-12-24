import { describe, expect, it } from "vitest";
import { TRICKS } from "./catalog";
import { MAX_DIFFICULTY, MAX_RARITY, RATINGS, ratingOf } from "./ratings";

describe("trick ratings", () => {
  it("rates every trick in the catalogue and nothing else", () => {
    expect(Object.keys(RATINGS).sort()).toEqual(TRICKS.map((t) => t.id).sort());
    expect(() => ratingOf("nope")).toThrow(/no rating for trick: nope/);
  });

  it("stays on the two scales and uses every step of them", () => {
    const steps = (max: number) => Array.from({ length: max }, (_, i) => i + 1);
    const used = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);
    const all = TRICKS.map((t) => ratingOf(t.id));
    expect(used(all.map((r) => r.difficulty))).toEqual(steps(MAX_DIFFICULTY));
    expect(used(all.map((r) => r.rarity))).toEqual(steps(MAX_RARITY));
  });

  it("never rates a trick easier than the tricks to learn before it", () => {
    for (const t of TRICKS) {
      for (const p of t.prerequisites ?? []) {
        expect(ratingOf(t.id).difficulty, `${t.id} after ${p}`).toBeGreaterThanOrEqual(ratingOf(p).difficulty);
      }
    }
  });
});
