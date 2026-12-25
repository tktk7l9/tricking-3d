// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { getByRole, getAllByRole, queryByRole, getByLabelText } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { TrickPicker } from "./TrickPicker";
import { TRICKS } from "../tricks/catalog";
import { ratingOf } from "../tricks/ratings";
import { makeState, mountHost } from "../test/helpers";

afterEach(() => {
  document.body.innerHTML = "";
});

function visibleTrickButtons(host: HTMLElement): HTMLButtonElement[] {
  return Array.from(host.querySelectorAll<HTMLButtonElement>(".trick-btn")).filter((b) => !b.hidden);
}

describe("TrickPicker", () => {
  it("renders one button per trick under the five category headings", () => {
    const host = mountHost("aside");
    new TrickPicker(host, makeState());

    expect(getByRole(host, "heading", { level: 2 }).textContent).toBe("技一覧");
    const h3 = getAllByRole(host, "heading", { level: 3 }).map((h) => h.textContent);
    expect(h3).toEqual(["キック", "フリップ", "ツイスト", "トランジション", "パワームーブ"]);
    expect(host.querySelectorAll(".trick-btn")).toHaveLength(TRICKS.length);
    expect(getByRole(host, "button", { name: /バク宙|Back Flip/ })).toBeTruthy();
  });

  it("shows how hard and how rare each trick is, in words for screen readers too", () => {
    const host = mountHost("aside");
    new TrickPicker(host, makeState());

    expect(host.querySelectorAll(".trick-btn .ratings")).toHaveLength(TRICKS.length);
    const cork = host.querySelector<HTMLElement>('[data-id="double-corkscrew"]')!;
    const { difficulty, rarity } = ratingOf("double-corkscrew");
    expect(getByRole(cork, "img", { name: `難易度 10段階の${difficulty}` }).textContent).toBe(`難易度 ${difficulty}`);
    expect(cork.querySelector<HTMLElement>(".bar")!.style.getPropertyValue("--filled")).toBe(`${difficulty * 10}%`);
    const stars = getByRole(cork, "img", { name: `レア度 5段階の${rarity}` }).textContent!;
    expect(stars.match(/★/g)).toHaveLength(rarity);
    expect(stars.match(/[★☆]/g)).toHaveLength(5);
    expect(host.querySelector(".legend")!.textContent).toContain("目安");
  });

  it("lets a long name wrap only between its words", () => {
    const host = mountHost("aside");
    new TrickPicker(host, makeState());
    const name = host.querySelector('[data-id="roundoff"] .jp')!;
    expect(name.innerHTML).toBe("ロンダート<wbr>（ラウンドオフ）");
    expect(name.textContent).toBe("ロンダート（ラウンドオフ）");
  });

  it("marks the current trick as pressed and follows state changes", async () => {
    const host = mountHost("aside");
    const state = makeState();
    new TrickPicker(host, state);

    const backFlip = host.querySelector<HTMLButtonElement>('[data-id="back-flip"]')!;
    const sideFlip = host.querySelector<HTMLButtonElement>('[data-id="side-flip"]')!;
    expect(backFlip.getAttribute("aria-pressed")).toBe("true");
    expect(sideFlip.getAttribute("aria-pressed")).toBe("false");

    await userEvent.click(sideFlip);
    expect(state.get("trickId")).toBe("side-flip");
    expect(sideFlip.getAttribute("aria-pressed")).toBe("true");
    expect(sideFlip.classList.contains("active")).toBe(true);
    expect(backFlip.getAttribute("aria-pressed")).toBe("false");

    state.set("trickId", "gainer");
    expect(host.querySelector('[data-id="gainer"]')!.getAttribute("aria-pressed")).toBe("true");
    expect(sideFlip.getAttribute("aria-pressed")).toBe("false");
  });

  it("filters tricks leniently and hides categories that become empty", async () => {
    const host = mountHost("aside");
    new TrickPicker(host, makeState());
    const search = getByLabelText(host, "技を検索") as HTMLInputElement;

    await userEvent.type(search, "こーく");
    const shown = visibleTrickButtons(host);
    expect(shown.map((b) => b.dataset.id)).toEqual(["corkscrew-round", "corkscrew-shuriken", "boxcutter", "corkscrew-swipeknife", "dragonfly-corkscrew", "corkscrew-doubleleg", "corkscrew", "corkscrew-hyper", "cork-swipe", "rodeo-corkscrew", "double-corkscrew", "corkscrew-snapu", "triple-corkscrew"]);
    const groups = Array.from(host.querySelectorAll<HTMLElement>(".group"));
    const visibleHeadings = groups.filter((g) => !g.hidden).map((g) => g.querySelector("h3")!.textContent);
    expect(visibleHeadings).toEqual(["キック", "フリップ", "ツイスト"]);
    expect(queryByRole(host, "status")).toBeNull();
  });

  it("explains when nothing matches, then restores everything when the query is cleared", async () => {
    const host = mountHost("aside");
    new TrickPicker(host, makeState());
    const search = getByLabelText(host, "技を検索") as HTMLInputElement;

    await userEvent.type(search, "zzz");
    expect(visibleTrickButtons(host)).toHaveLength(0);
    const status = getByRole(host, "status");
    expect(status.textContent).toContain("該当する技がありません");

    await userEvent.clear(search);
    expect(visibleTrickButtons(host)).toHaveLength(TRICKS.length);
    expect(queryByRole(host, "status")).toBeNull();
    expect(host.querySelectorAll<HTMLElement>(".group[hidden]")).toHaveLength(0);
  });

  it("matches English names ignoring case and spaces", async () => {
    const host = mountHost("aside");
    new TrickPicker(host, makeState());
    const search = getByLabelText(host, "技を検索") as HTMLInputElement;
    await userEvent.type(search, "Front Flip");
    expect(visibleTrickButtons(host).map((b) => b.dataset.id)).toEqual(["front-flip"]);
  });

  describe("order and conditions", () => {
    const headings = (host: HTMLElement) => getAllByRole(host, "heading", { level: 3 }).map((h) => h.textContent);

    it("reorders the list under headings of the chosen scale and keeps the search", async () => {
      const host = mountHost("aside");
      const state = makeState();
      new TrickPicker(host, state);

      await userEvent.selectOptions(getByLabelText(host, "並び順"), "難易度が高い順");
      expect(headings(host)[0]).toBe("難易度 10");
      expect(visibleTrickButtons(host)).toHaveLength(TRICKS.length);
      expect(host.querySelector('[data-id="back-flip"]')!.getAttribute("aria-pressed")).toBe("true");

      await userEvent.type(getByLabelText(host, "技を検索"), "corkscrew");
      const levels = visibleTrickButtons(host).map((b) => ratingOf(b.dataset.id!).difficulty);
      expect(levels.length).toBeGreaterThan(5);
      expect(levels).toEqual([...levels].sort((a, b) => b - a));
    });

    it("keeps the conditions folded until asked for", async () => {
      const host = mountHost("aside");
      new TrickPicker(host, makeState());
      const toggle = getByRole(host, "button", { name: "絞り込み" });
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      expect(queryByRole(host, "group", { name: "カテゴリ" })).toBeNull();
      await userEvent.click(toggle);
      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      expect(getByRole(host, "group", { name: "カテゴリ" })).toBeTruthy();
    });

    it("narrows by category, difficulty and rarity together, and clears them at once", async () => {
      const host = mountHost("aside");
      new TrickPicker(host, makeState());
      const toggle = getByRole(host, "button", { name: "絞り込み" });
      await userEvent.click(toggle);

      const kick = getByRole(host, "button", { name: "キック" });
      await userEvent.click(kick);
      expect(kick.getAttribute("aria-pressed")).toBe("true");
      expect(headings(host)).toEqual(["キック"]);

      await userEvent.selectOptions(getByLabelText(host, "難易度の下限"), "9");
      await userEvent.selectOptions(getByLabelText(host, "レア度の上限"), "★4");
      const expected = TRICKS.filter((t) => {
        const r = ratingOf(t.id);
        return t.category === "kick" && r.difficulty >= 9 && r.rarity <= 4;
      });
      expect(expected.length).toBeGreaterThan(0);
      expect(visibleTrickButtons(host).map((b) => b.dataset.id)).toEqual(expected.map((t) => t.id));
      expect(toggle.textContent).toBe("絞り込み 3");
      expect(host.querySelector(".list-result")!.textContent).toContain(`${TRICKS.length}技中 ${expected.length}技`);

      await userEvent.click(getByRole(host, "button", { name: "条件を消す" }));
      expect(visibleTrickButtons(host)).toHaveLength(TRICKS.length);
      expect(kick.getAttribute("aria-pressed")).toBe("false");
      expect((getByLabelText(host, "難易度の下限") as HTMLSelectElement).value).toBe("1");
      expect(toggle.textContent).toBe("絞り込み");
      expect(document.activeElement).toBe(toggle);
      expect(host.querySelector<HTMLElement>(".list-result")!.hidden).toBe(true);
    });

    it("lets a category go again, and pulls the other end of a range along", async () => {
      const host = mountHost("aside");
      new TrickPicker(host, makeState());
      await userEvent.click(getByRole(host, "button", { name: "絞り込み" }));
      const flip = getByRole(host, "button", { name: "フリップ" });
      await userEvent.click(flip);
      await userEvent.click(flip);
      expect(visibleTrickButtons(host)).toHaveLength(TRICKS.length);

      await userEvent.selectOptions(getByLabelText(host, "難易度の上限"), "3");
      await userEvent.selectOptions(getByLabelText(host, "難易度の下限"), "6");
      expect((getByLabelText(host, "難易度の上限") as HTMLSelectElement).value).toBe("6");
      expect(visibleTrickButtons(host).every((b) => ratingOf(b.dataset.id!).difficulty === 6)).toBe(true);
    });

    it("says so when the conditions leave nothing", async () => {
      const host = mountHost("aside");
      new TrickPicker(host, makeState());
      await userEvent.click(getByRole(host, "button", { name: "絞り込み" }));
      await userEvent.selectOptions(getByLabelText(host, "難易度の上限"), "1");
      await userEvent.selectOptions(getByLabelText(host, "レア度の下限"), "★5");
      expect(visibleTrickButtons(host)).toHaveLength(0);
      expect(getByRole(host, "status").textContent).toContain("絞り込みの条件を減らして");
    });
  });
});
