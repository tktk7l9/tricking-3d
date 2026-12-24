import { TRICKS, type TrickCategory, type TrickMeta } from "../tricks/catalog";
import { MAX_DIFFICULTY, MAX_RARITY, ratingOf, type Rating } from "../tricks/ratings";
import { CATEGORY_LABEL } from "./labels";

/* Which tricks the sidebar lists, and in what order. */

export type TrickSort =
  | "category"
  | "difficulty-asc"
  | "difficulty-desc"
  | "rarity-asc"
  | "rarity-desc";

export const SORT_LABEL: Record<TrickSort, string> = {
  category: "カテゴリ順",
  "difficulty-asc": "難易度が低い順",
  "difficulty-desc": "難易度が高い順",
  "rarity-asc": "レア度が低い順",
  "rarity-desc": "レア度が高い順",
};

/** Lowest and highest level shown, both included. */
export type Range = readonly [min: number, max: number];

export type TrickFilter = {
  /** none chosen means every category */
  categories: ReadonlySet<TrickCategory>;
  difficulty: Range;
  rarity: Range;
};

export const FULL_RANGE = {
  difficulty: [1, MAX_DIFFICULTY],
  rarity: [1, MAX_RARITY],
} as const satisfies Record<keyof Rating, Range>;

export const NO_FILTER: TrickFilter = { categories: new Set(), ...FULL_RANGE };

const narrowed = (range: Range, full: Range) => range[0] !== full[0] || range[1] !== full[1];

/** How many of the three conditions (category, difficulty, rarity) narrow the list. */
export function activeConditions(f: TrickFilter): number {
  return [
    f.categories.size > 0,
    narrowed(f.difficulty, FULL_RANGE.difficulty),
    narrowed(f.rarity, FULL_RANGE.rarity),
  ].filter(Boolean).length;
}

export function passesFilter(t: TrickMeta, f: TrickFilter): boolean {
  const { difficulty, rarity } = ratingOf(t.id);
  return (
    (f.categories.size === 0 || f.categories.has(t.category)) &&
    difficulty >= f.difficulty[0] &&
    difficulty <= f.difficulty[1] &&
    rarity >= f.rarity[0] &&
    rarity <= f.rarity[1]
  );
}

/** Set one end of a range; the other end follows when they would cross. */
export function withEnd(range: Range, end: "min" | "max", value: number): Range {
  return end === "min" ? [value, Math.max(value, range[1])] : [Math.min(value, range[0]), value];
}

export type TrickGroup = { heading: string; tricks: TrickMeta[] };

/**
 * The tricks under the headings of the chosen order, empty groups left out:
 * one group per category in catalogue order, or one per level of difficulty or
 * rarity. Inside a level, the other scale decides from low to high.
 */
export function groupTricks(tricks: readonly TrickMeta[], sort: TrickSort): TrickGroup[] {
  if (sort === "category") {
    return (Object.keys(CATEGORY_LABEL) as TrickCategory[])
      .map((c) => ({ heading: CATEGORY_LABEL[c], tricks: tricks.filter((t) => t.category === c) }))
      .filter((g) => g.tricks.length > 0);
  }
  const [key, direction] = sort.split("-") as [keyof Rating, "asc" | "desc"];
  const other = key === "difficulty" ? "rarity" : "difficulty";
  const [min, max] = FULL_RANGE[key];
  const levels = Array.from({ length: max - min + 1 }, (_, i) => (direction === "asc" ? min + i : max - i));
  return levels
    .map((level) => ({
      heading: key === "difficulty" ? `難易度 ${level}` : `レア度 ★${level}`,
      tricks: tricks
        .filter((t) => ratingOf(t.id)[key] === level)
        .sort((a, b) => ratingOf(a.id)[other] - ratingOf(b.id)[other]),
    }))
    .filter((g) => g.tricks.length > 0);
}

/** Every trick that passes the filter and `matches`, grouped in the chosen order. */
export function listTricks(
  sort: TrickSort,
  filter: TrickFilter,
  matches: (t: TrickMeta) => boolean = () => true,
): TrickGroup[] {
  return groupTricks(
    TRICKS.filter((t) => passesFilter(t, filter) && matches(t)),
    sort,
  );
}
