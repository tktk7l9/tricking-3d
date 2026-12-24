import type { AppState } from "../state/AppState";
import { TRICKS, type TrickMeta } from "../tricks/catalog";
import { MAX_DIFFICULTY, MAX_RARITY, ratingOf } from "../tricks/ratings";
import { matchesQuery, normalizeSearch } from "../lib/search";
import { escapeHtml, phraseHtml } from "../lib/phrases";
import { listTricks } from "../lib/trickList";
import { TrickListControls } from "./TrickListControls";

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

    const controls = new TrickListControls(host, () => update());

    const legend = el(
      "p",
      `難易度は${MAX_DIFFICULTY}段階、レア度は${MAX_RARITY}段階の目安です。★が多いほど珍しい技です。`,
    );
    legend.className = "legend";
    host.appendChild(legend);

    const empty = el("p", "該当する技がありません。別の言葉で探すか、絞り込みの条件を減らしてください。");
    empty.className = "empty";
    empty.setAttribute("role", "status");
    empty.hidden = true;
    host.appendChild(empty);

    const list = el("div", "");
    host.appendChild(list);

    const buttons = new Map<string, HTMLButtonElement>();
    for (const t of TRICKS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "trick-btn";
      btn.dataset.id = t.id;
      btn.innerHTML = `<div class="jp">${phraseHtml(t.nameJp)}</div><div class="en">${escapeHtml(t.nameEn)}</div>`;
      btn.appendChild(ratings(t.id));
      btn.addEventListener("click", () => state.set("trickId", t.id));
      buttons.set(t.id, btn);
    }
    const haystack = new Map(TRICKS.map((t) => [t.id, normalizeSearch(`${t.nameJp} ${t.nameEn} ${t.id}`)]));

    const update = () => {
      const groups = listTricks(controls.sort, controls.filter, (t) =>
        matchesQuery(haystack.get(t.id)!, search.value),
      );
      list.replaceChildren(
        ...groups.map(({ heading, tricks }) => {
          const wrap = el("div", "");
          wrap.className = "group";
          wrap.append(el("h3", heading), ...tricks.map((t) => buttons.get(t.id)!));
          return wrap;
        }),
      );
      const listed = groups.reduce((n, g) => n + g.tricks.length, 0);
      controls.setCount(listed, TRICKS.length);
      empty.hidden = listed > 0;
    };
    update();
    search.addEventListener("input", update);

    state.subscribe(
      "trickId",
      (id) => {
        for (const [trick, b] of buttons) {
          const active = trick === id;
          b.classList.toggle("active", active);
          b.setAttribute("aria-pressed", String(active));
        }
      },
      true,
    );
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
