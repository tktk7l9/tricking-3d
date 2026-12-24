// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { getAllByRole, getByRole, getByText } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { InfoPanel } from "./InfoPanel";
import { getTrick } from "../tricks/catalog";
import { makeState, mountHost } from "../test/helpers";

afterEach(() => {
  document.body.innerHTML = "";
});

function keypointButtons(host: HTMLElement): HTMLButtonElement[] {
  return Array.from(host.querySelectorAll<HTMLButtonElement>("button.kp"));
}

describe("InfoPanel", () => {
  it("describes the current trick in plain Japanese", () => {
    const host = mountHost("aside");
    new InfoPanel(host, makeState({ trickId: "back-flip" }));
    const trick = getTrick("back-flip");

    expect(getByRole(host, "heading", { level: 2 }).textContent).toBe(trick.nameJp);
    expect(getByText(host, trick.nameEn)).toBeTruthy();
    expect(getByText(host, "カテゴリ").nextElementSibling!.textContent).toBe("フリップ");
    expect(getByText(host, "踏切").nextElementSibling!.textContent).toBe("両足");
    expect(getByText(host, "着地", { selector: "dt" }).nextElementSibling!.textContent).toBe("両足");
    expect(getByText(host, "主回転軸").nextElementSibling!.textContent).toBe("X 軸（左右・宙返り）");
    expect(getByText(host, "捻り軸").nextElementSibling!.textContent).toBe("なし");
    expect(getByText(host, "所要時間").nextElementSibling!.textContent).toBe("3.00 s");
    expect(getByText(host, trick.description)).toBeTruthy();
    expect(host.classList.contains("info-panel")).toBe(true);
  });

  it("names the freeze or the pose a power move ends in", () => {
    const host = mountHost("aside");
    const state = makeState({ trickId: "windmill" });
    new InfoPanel(host, state);
    expect(getByText(host, "終わり", { selector: "dt" }).nextElementSibling!.textContent).toBe("チェアフリーズ");
    state.set("trickId", "back-spin");
    expect(getByText(host, "終わり", { selector: "dt" }).nextElementSibling!.textContent).toBe("座りポーズ");
  });

  it("shows the trick for the side the reader spins to, and keeps the focus on the switch", async () => {
    const host = mountHost("aside");
    const state = makeState({ trickId: "butterfly-twist" });
    new InfoPanel(host, state);
    const group = getByRole(host, "group", { name: "回る向き" });
    expect(getAllByRole(group, "button").map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([
      ["左回り", "true"],
      ["右回り", "false"],
    ]);
    expect(getByText(host, "踏切").nextElementSibling!.textContent).toBe("左足");

    await userEvent.click(getByRole(host, "button", { name: "右回り" }));
    expect(state.get("spin")).toBe("right");
    expect(getByText(host, "踏切").nextElementSibling!.textContent).toBe("右足");
    expect(host.querySelector(".desc")!.textContent).toContain("右肩越しに床を見て踏み切った右足から着地");
    expect(keypointButtons(host).map((b) => b.textContent)).toContain("1.73s右足踏切・胸を床へ");
    const pressed = getByRole(host, "button", { name: "右回り" });
    expect(pressed.getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(pressed);

    // The choice stays when another trick is opened.
    state.set("trickId", "aerial");
    expect(getByRole(host, "button", { name: "右回り" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("says which colour is which side, whichever way the tricker spins", () => {
    const host = mountHost("aside");
    const state = makeState();
    new InfoPanel(host, state);
    expect(getByText(host, "青が左の手足")).toBeTruthy();
    expect(getByText(host, "オレンジが右の手足")).toBeTruthy();
    state.set("spin", "right");
    expect(getByText(host, "青が左の手足")).toBeTruthy();
  });

  it("lets a long name wrap only between its words", () => {
    const host = mountHost("aside");
    new InfoPanel(host, makeState({ trickId: "sailor-moon-round" }));
    const h2 = getByRole(host, "heading", { level: 2 });
    expect(h2.innerHTML).toBe("セーラームーン<wbr>ラウンド");
    expect(h2.textContent).toBe(getTrick("sailor-moon-round").nameJp);
  });

  it("lists every keypoint with its time, keeping the last one inside the clip", () => {
    const host = mountHost("aside");
    new InfoPanel(host, makeState({ trickId: "back-flip" }));
    const trick = getTrick("back-flip");
    const buttons = keypointButtons(host);
    expect(buttons).toHaveLength(trick.keypoints.length);
    expect(buttons[0].textContent).toBe(`0.00s${trick.keypoints[0].label}`);
    const last = buttons[buttons.length - 1];
    expect(last.textContent).toContain("立ち上がる");
    // 1.0 * 3 would wrap the looping player to frame 0; the label shows the clamped time.
    expect(last.querySelector(".t")!.textContent).toBe("3.00s");
  });

  it("pressing a keypoint pauses and seeks to that moment", async () => {
    const host = mountHost("aside");
    const state = makeState({ trickId: "back-flip", playing: true });
    new InfoPanel(host, state);
    const trick = getTrick("back-flip");
    const buttons = keypointButtons(host);

    await userEvent.click(buttons[1]);
    expect(state.get("playing")).toBe(false);
    expect(state.get("time")).toBeCloseTo(trick.keypoints[1].t * trick.duration);
    expect(buttons[1].getAttribute("aria-current")).toBe("step");

    await userEvent.click(buttons[buttons.length - 1]);
    expect(state.get("time")).toBeLessThan(trick.duration);
    expect(state.get("time")).toBeGreaterThan(trick.duration - 0.01);
  });

  it("highlights the keypoint nearest to the playhead and clears it when none is close", () => {
    const host = mountHost("aside");
    const state = makeState({ trickId: "back-flip" });
    new InfoPanel(host, state);
    const trick = getTrick("back-flip");
    const buttons = keypointButtons(host);
    const t1 = trick.keypoints[1].t * trick.duration;

    state.set("time", t1 + 0.05);
    expect(buttons[1].classList.contains("active")).toBe(true);
    expect(buttons[1].getAttribute("aria-current")).toBe("step");
    expect(buttons[0].hasAttribute("aria-current")).toBe(false);

    // Midway between two keypoints that are far apart: nothing is current.
    const gap = trick.keypoints
      .map((k, i) => (i > 0 ? k.t - trick.keypoints[i - 1].t : 0))
      .reduce((a, b) => Math.max(a, b), 0);
    expect(gap * trick.duration).toBeGreaterThan(0.3);
    const gapIdx = trick.keypoints.findIndex((k, i) => i > 0 && k.t - trick.keypoints[i - 1].t === gap);
    const mid = ((trick.keypoints[gapIdx - 1].t + trick.keypoints[gapIdx].t) / 2) * trick.duration;
    state.set("time", mid);
    expect(host.querySelector("[aria-current]")).toBeNull();
    expect(host.querySelector(".kp.active")).toBeNull();
  });

  it("re-renders when the trick changes and drops the old keypoints", () => {
    const host = mountHost("aside");
    const state = makeState({ trickId: "back-flip" });
    new InfoPanel(host, state);
    state.set("trickId", "cheat-kick");
    const trick = getTrick("cheat-kick");
    expect(getByRole(host, "heading", { level: 2 }).textContent).toBe(trick.nameJp);
    expect(getByText(host, "踏切").nextElementSibling!.textContent).toBe("右足");
    expect(getByText(host, "着地", { selector: "dt" }).nextElementSibling!.textContent).toBe("左足");
    expect(getByText(host, "捻り軸").nextElementSibling!.textContent).toBe("Y 軸（縦・ひねり）");
    expect(keypointButtons(host)).toHaveLength(trick.keypoints.length);
    expect(getAllByRole(host, "heading", { level: 2 })).toHaveLength(1);
  });

  it("keeps the first keypoint current right after switching tricks while paused at 0", () => {
    const host = mountHost("aside");
    const state = makeState({ trickId: "back-flip", time: 0, playing: false });
    new InfoPanel(host, state);
    state.set("trickId", "cheat-kick");
    expect(keypointButtons(host)[0].getAttribute("aria-current")).toBe("step");
  });
});

describe("InfoPanel progression", () => {
  const progression = (host: HTMLElement) => getByRole(host, "region", { name: /技のつながり/ });
  /** The links (or the "none" note) under one of the two progression headings. */
  const group = (host: HTMLElement, heading: string) => {
    const next = getByRole(progression(host), "heading", { level: 4, name: heading }).nextElementSibling!;
    return {
      hrefs: Array.from(next.querySelectorAll("a")).map((a) => a.getAttribute("href")),
      text: next.textContent,
    };
  };

  afterEach(() => {
    history.replaceState(null, "", "/");
  });

  it("shows the tricks to learn first and the tricks this one leads to, each linking to that trick", () => {
    const host = mountHost("aside");
    new InfoPanel(host, makeState({ trickId: "540-gyro" }));
    expect(group(host, "先に覚える技").hrefs).toEqual(["#540-kick"]);
    expect(group(host, "次に挑戦できる技").hrefs).toEqual(["#cheat-900-gyro", "#backside-900-gyro"]);
    // Screen readers hear both names, as separate words.
    expect(getByRole(host, "link", { name: "540キック 540 Kick" })).toBeTruthy();
  });

  it("lists every neighbour of a trick with many, in catalogue order", () => {
    const host = mountHost("aside");
    new InfoPanel(host, makeState({ trickId: "back-flip" }));
    expect(group(host, "先に覚える技").text).toBe("収録している技の中にはありません");
    expect(group(host, "次に挑戦できる技").hrefs).toEqual(["#x-out", "#back-pike", "#double-back-tuck", "#flash-kick", "#arabian", "#gainer"]);
  });

  it("follows the links as page navigation and keeps the new trick's name in focus", async () => {
    const host = mountHost("aside");
    const state = makeState({ trickId: "540-gyro" });
    new InfoPanel(host, state);
    await userEvent.click(getByRole(host, "link", { name: /^540キック/ }));
    expect(location.hash).toBe("#540-kick");
    state.set("trickId", "540-kick"); // what the app does on hashchange
    const h2 = getByRole(host, "heading", { level: 2 });
    expect(h2.textContent).toBe("540キック");
    expect(document.activeElement).toBe(h2);
  });

  it("keeps focus on the name when the browser goes back to the previous trick", () => {
    const host = mountHost("aside");
    const state = makeState({ trickId: "540-kick" });
    new InfoPanel(host, state);
    getByRole(host, "heading", { level: 2 }).focus();
    state.set("trickId", "540-gyro"); // back
    const h2 = getByRole(host, "heading", { level: 2 });
    expect(h2.textContent).toBe("540ジャイロ");
    expect(document.activeElement).toBe(h2);
  });

  it("leaves focus where it is when the trick is picked from elsewhere (e.g. the trick list)", () => {
    const host = mountHost("aside");
    const elsewhere = mountHost("button");
    const state = makeState({ trickId: "540-gyro" });
    new InfoPanel(host, state);
    elsewhere.focus();
    state.set("trickId", "back-flip");
    expect(document.activeElement).toBe(elsewhere);
  });
});
