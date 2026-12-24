import type { AppState } from "../state/AppState";
import { clampSeekTime, stepTime } from "../lib/seek";
import { shortcutFor } from "../lib/shortcuts";

const SPEEDS = [0.1, 0.25, 0.5, 1, 1.5, 2];

export class Timeline {
  private state: AppState;
  private playBtn!: HTMLButtonElement;
  private slider!: HTMLInputElement;
  private timeLabel!: HTMLSpanElement;

  constructor(host: HTMLElement, state: AppState) {
    this.state = state;
    host.innerHTML = "";

    this.playBtn = button("▶", "tl-button primary", "再生（Space）");
    const stepBack = button("|◀", "tl-button", "1コマ戻る（←）");
    const stepFwd = button("▶|", "tl-button", "1コマ進む（→）");

    const scrub = document.createElement("div");
    scrub.className = "tl-scrubber";
    this.slider = document.createElement("input");
    this.slider.type = "range";
    this.slider.min = "0";
    this.slider.max = "1";
    this.slider.step = "0.001";
    this.slider.value = "0";
    this.slider.setAttribute("aria-label", "再生位置");
    scrub.appendChild(this.slider);

    this.timeLabel = document.createElement("span");
    this.timeLabel.className = "tl-time";
    this.timeLabel.textContent = "0.00 / 0.00 s";

    // Buttons on the page, not a <select>: its menu is drawn by the browser, and
    // the one in the Claude desktop app was seen closing it as soon as it opened.
    const speeds = document.createElement("div");
    speeds.className = "tl-speed";
    speeds.setAttribute("role", "group");
    speeds.setAttribute("aria-label", "再生速度");
    for (const s of SPEEDS) {
      const b = button(`${s}×`, "tl-button", `${s}×で再生`);
      b.addEventListener("click", () => state.set("speed", s));
      state.subscribe(
        "speed",
        (current) => {
          b.classList.toggle("active", current === s);
          b.setAttribute("aria-pressed", String(current === s));
        },
        true,
      );
      speeds.appendChild(b);
    }

    host.append(this.playBtn, stepBack, stepFwd, scrub, this.timeLabel, speeds);

    // Wiring
    const togglePlay = () => state.set("playing", !state.get("playing"));
    const step = (dir: 1 | -1) => {
      state.set("playing", false);
      state.set("time", stepTime(state.get("time"), state.get("duration"), dir));
    };
    this.playBtn.addEventListener("click", togglePlay);
    stepBack.addEventListener("click", () => step(-1));
    stepFwd.addEventListener("click", () => step(1));
    this.slider.addEventListener("input", () => {
      state.set("playing", false);
      const u = parseFloat(this.slider.value);
      const d = state.get("duration");
      // The far right of the slider is the landing pose, not a wrap back to 0.
      state.set("time", clampSeekTime(u * d, d));
    });

    // Keyboard shortcuts for the most frequent analysis actions (SHIG 22).
    window.addEventListener("keydown", (e) => {
      const target = e.target instanceof HTMLElement ? e.target : document.body;
      const action = shortcutFor({
        key: e.key,
        targetTag: target.tagName,
        targetType: target instanceof HTMLInputElement ? target.type : undefined,
        isContentEditable: target.isContentEditable,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
      });
      if (!action) return;
      e.preventDefault();
      if (action === "toggle-play") togglePlay();
      else step(action === "step-back" ? -1 : 1);
    });

    state.subscribe(
      "playing",
      (p) => {
        this.playBtn.textContent = p ? "⏸" : "▶";
        const label = p ? "一時停止（Space）" : "再生（Space）";
        this.playBtn.setAttribute("aria-label", label);
        this.playBtn.title = label;
      },
      true,
    );
    state.subscribe("time", () => this.refreshLabel());
    state.subscribe("duration", () => this.refreshLabel(), true);
  }

  /** Pull the latest time without firing the input event. */
  syncFromTime(t: number) {
    const d = this.state.get("duration");
    if (d <= 0) return;
    const u = t / d;
    if (Math.abs(parseFloat(this.slider.value) - u) > 1e-3) {
      this.slider.value = u.toString();
    }
    this.refreshLabel();
  }

  private refreshLabel() {
    const t = this.state.get("time");
    const d = this.state.get("duration");
    this.timeLabel.textContent = `${t.toFixed(2)} / ${d.toFixed(2)} s`;
    // The range runs 0..1; announce seconds instead of the raw fraction.
    this.slider.setAttribute("aria-valuetext", `${t.toFixed(2)}秒 / ${d.toFixed(2)}秒`);
  }
}

function button(text: string, cls: string, label: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  b.textContent = text;
  b.setAttribute("aria-label", label);
  b.title = label;
  return b;
}
