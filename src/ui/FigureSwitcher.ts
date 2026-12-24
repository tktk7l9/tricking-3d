import type { AppState } from "../state/AppState";
import { FIGURE_IDS, FIGURE_LABEL } from "../lib/figure";

const HINT = {
  man: "計測用スーツの男性",
  woman: "計測用スーツの女性。体格と重さの配分に合わせて動きを計算します",
  skeleton: "骨格が透けて見える体",
};

const STATUS_TEXT = {
  shown: "",
  loading: "人物を読み込んでいます…",
  failed: "人物を読み込めませんでした。通信状況を確認して、もう一度選んでください。",
};

/** Who performs the tricks. */
export class FigureSwitcher {
  constructor(host: HTMLElement, state: AppState) {
    host.innerHTML = "";
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    const group = document.createElement("div");
    group.className = "choices";
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", "人物");
    host.append(status, group);

    for (const id of FIGURE_IDS) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "hud-btn";
      b.textContent = FIGURE_LABEL[id];
      b.title = HINT[id];
      b.addEventListener("click", () => state.set("figure", id));
      state.subscribe(
        "figure",
        (figure) => {
          b.classList.toggle("active", figure === id);
          b.setAttribute("aria-pressed", String(figure === id));
        },
        true,
      );
      group.appendChild(b);
    }
    state.subscribe(
      "figureStatus",
      (s) => {
        status.textContent = STATUS_TEXT[s];
        group.setAttribute("aria-busy", String(s === "loading"));
      },
      true,
    );
  }
}
