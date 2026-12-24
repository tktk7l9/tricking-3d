import type { TrickCategory } from "../tricks/catalog";
import type { Rating } from "../tricks/ratings";
import { CATEGORY_LABEL } from "../lib/labels";
import {
  FULL_RANGE,
  NO_FILTER,
  SORT_LABEL,
  activeConditions,
  withEnd,
  type TrickFilter,
  type TrickSort,
} from "../lib/trickList";

const SCALES: { key: keyof Rating; label: string; option: (level: number) => string }[] = [
  { key: "difficulty", label: "難易度", option: (n) => String(n) },
  { key: "rarity", label: "レア度", option: (n) => `★${n}` },
];

/** The order and the conditions of the trick list, set above it. */
export class TrickListControls {
  sort: TrickSort = "category";
  filter: TrickFilter = NO_FILTER;
  private toggle: HTMLButtonElement;
  private clear: HTMLButtonElement;
  private count: HTMLElement;
  private result: HTMLElement;
  private chips = new Map<TrickCategory, HTMLButtonElement>();
  private ends = new Map<keyof Rating, Record<"min" | "max", HTMLSelectElement>>();

  constructor(
    host: HTMLElement,
    private onChange: () => void,
  ) {
    const bar = div("list-bar");
    const sort = select(Object.entries(SORT_LABEL));
    sort.setAttribute("aria-label", "並び順");
    sort.addEventListener("change", () => {
      this.sort = sort.value as TrickSort;
      this.onChange();
    });

    const panel = div("list-filter");
    panel.id = "list-filter";
    panel.hidden = true;
    // A button, not <summary>: Space on it must not also start the playback (lib/shortcuts.ts).
    this.toggle = button("絞り込み", "hud-btn");
    this.toggle.setAttribute("aria-controls", panel.id);
    this.toggle.setAttribute("aria-expanded", "false");
    this.toggle.addEventListener("click", () => {
      panel.hidden = !panel.hidden;
      this.toggle.setAttribute("aria-expanded", String(!panel.hidden));
    });
    bar.append(sort, this.toggle);

    const chips = div("chips");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "カテゴリ");
    for (const [category, label] of Object.entries(CATEGORY_LABEL) as [TrickCategory, string][]) {
      const chip = button(label, "hud-btn");
      chip.addEventListener("click", () => {
        const categories = new Set(this.filter.categories);
        if (!categories.delete(category)) categories.add(category);
        this.setFilter({ ...this.filter, categories });
      });
      chips.appendChild(chip);
      this.chips.set(category, chip);
    }
    panel.appendChild(chips);

    for (const { key, label, option } of SCALES) {
      const row = div("range");
      const [lowest, highest] = FULL_RANGE[key];
      const levels = Array.from({ length: highest - lowest + 1 }, (_, i) => lowest + i);
      const end = (which: "min" | "max", name: string) => {
        const s = select(levels.map((n) => [String(n), option(n)]));
        s.setAttribute("aria-label", `${label}の${name}`);
        s.addEventListener("change", () =>
          this.setFilter({ ...this.filter, [key]: withEnd(this.filter[key], which, Number(s.value)) }),
        );
        return s;
      };
      const ends = { min: end("min", "下限"), max: end("max", "上限") };
      const name = document.createElement("span");
      name.textContent = label;
      row.append(name, ends.min, "〜", ends.max);
      panel.appendChild(row);
      this.ends.set(key, ends);
    }

    this.result = div("list-result");
    this.count = document.createElement("span");
    this.count.setAttribute("aria-live", "polite");
    this.clear = button("条件を消す", "link-btn");
    this.clear.addEventListener("click", () => {
      this.setFilter(NO_FILTER);
      this.toggle.focus(); // the button just pressed is gone
    });
    this.result.append(this.count, this.clear);

    host.append(bar, panel, this.result);
    this.show();
  }

  /** Say how many tricks are listed, unless all of them are. */
  setCount(listed: number, total: number) {
    this.count.textContent = listed < total ? `${total}技中 ${listed}技` : "";
    this.result.hidden = listed === total && activeConditions(this.filter) === 0;
  }

  private setFilter(filter: TrickFilter) {
    this.filter = filter;
    this.show();
    this.onChange();
  }

  private show() {
    const active = activeConditions(this.filter);
    this.toggle.textContent = active > 0 ? `絞り込み ${active}` : "絞り込み";
    this.toggle.classList.toggle("active", active > 0);
    this.clear.hidden = active === 0;
    for (const [category, chip] of this.chips) {
      const on = this.filter.categories.has(category);
      chip.classList.toggle("active", on);
      chip.setAttribute("aria-pressed", String(on));
    }
    for (const [key, ends] of this.ends) {
      ends.min.value = String(this.filter[key][0]);
      ends.max.value = String(this.filter[key][1]);
    }
  }
}

function div(className: string): HTMLDivElement {
  const e = document.createElement("div");
  e.className = className;
  return e;
}

function button(text: string, className: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = className;
  b.textContent = text;
  return b;
}

function select(options: [value: string, label: string][]): HTMLSelectElement {
  const s = document.createElement("select");
  for (const [value, label] of options) s.appendChild(new Option(label, value));
  return s;
}
