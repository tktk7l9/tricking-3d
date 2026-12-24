import type { AppState } from "../state/AppState";
import { TRICKS, type TrickCategory, type TrickMeta } from "../tricks/catalog";
import { MAX_DIFFICULTY, MAX_RARITY, ratingOf } from "../tricks/ratings";
import { CATEGORY_LABEL } from "../lib/labels";
import { matchesQuery, normalizeSearch } from "../lib/search";
import { escapeHtml, phraseHtml } from "../lib/phrases";

export class TrickPicker {
  constructor(host: HTMLElement, state: AppState) {
    host.classList.add("sidebar");
    const heading = el("h2", "技一覧");
    heading.id = "tricks-heading";
    const search = el("input", "") as HTMLInputElement;
    search.type = "search";
    search.placeholder = "技を検索（ひらがな・英語も可）";
    search.setAttribute("aria-label", "技を検索");
    search.className = "search";
    host.appendChild(heading);
    host.appendChild(search);

    const legend = el(
      "p",
      `難易度は${MAX_DIFFICULTY}段階、レア度は${MAX_RARITY}段階の目安です。★が多いほど珍しい技です。`,
    );
    legend.className = "legend";
    host.appendChild(legend);

    const empty = el("p", "該当する技がありません。別の言葉で探すか、検索欄を空にしてください。");
    empty.className = "empty";
    empty.setAttribute("role", "status");
    empty.hidden = true;
    host.appendChild(empty);

    const groups: Record<TrickCategory, HTMLDivElement> = {
      kick: el("div", ""),
      flip: el("div", ""),
      twist: el("div", ""),
      transition: el("div", ""),
    } as Record<TrickCategory, HTMLDivElement>;
    const buttons: HTMLButtonElement[] = [];

    for (const cat of Object.keys(groups) as TrickCategory[]) {
      const wrap = groups[cat];
      wrap.className = "group";
      wrap.appendChild(el("h3", CATEGORY_LABEL[cat]));
      host.appendChild(wrap);
    }

    for (const t of TRICKS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "trick-btn";
      btn.dataset.id = t.id;
      btn.dataset.search = normalizeSearch(`${t.nameJp} ${t.nameEn} ${t.id}`);
      btn.innerHTML = `<div class="jp">${phraseHtml(t.nameJp)}</div><div class="en">${escapeHtml(t.nameEn)}</div>`;
      btn.appendChild(ratings(t.id));
      btn.addEventListener("click", () => state.set("trickId", t.id));
      groups[t.category].appendChild(btn);
      buttons.push(btn);
    }

    state.subscribe(
      "trickId",
      (id) => {
        for (const b of buttons) {
          const active = b.dataset.id === id;
          b.classList.toggle("active", active);
          b.setAttribute("aria-pressed", String(active));
        }
      },
      true,
    );

    search.addEventListener("input", () => {
      let visible = 0;
      for (const b of buttons) {
        const match = matchesQuery(b.dataset.search ?? "", search.value);
        b.hidden = !match;
        if (match) visible++;
      }
      // Hide category headings whose tricks are all filtered out.
      for (const wrap of Object.values(groups)) {
        wrap.hidden = !wrap.querySelector(".trick-btn:not([hidden])");
      }
      empty.hidden = visible > 0;
    });
  }
}

/** The line under a trick's name: difficulty as a number and a bar, rarity as stars. */
function ratings(id: string): HTMLElement {
  const { difficulty, rarity } = ratingOf(id);
  const row = el("div", "");
  row.className = "ratings";

  const diff = el("span", "");
  diff.setAttribute("role", "img");
  diff.setAttribute("aria-label", `難易度 ${MAX_DIFFICULTY}段階の${difficulty}`);
  diff.innerHTML = `難易度 <b>${difficulty}</b><span class="bar"></span>`;
  diff.querySelector<HTMLElement>(".bar")!.style.setProperty("--filled", `${(difficulty / MAX_DIFFICULTY) * 100}%`);

  const rare = el("span", "");
  rare.setAttribute("role", "img");
  rare.setAttribute("aria-label", `レア度 ${MAX_RARITY}段階の${rarity}`);
  rare.innerHTML = `レア度 <span class="stars">${"★".repeat(rarity)}<span>${"☆".repeat(MAX_RARITY - rarity)}</span></span>`;

  row.append(diff, rare);
  return row;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  return e;
}

// Keep TrickMeta exported for any consumer
export type { TrickMeta };
