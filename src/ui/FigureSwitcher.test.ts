// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { getAllByRole, getByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { FigureSwitcher } from "./FigureSwitcher";
import { makeState, mountHost } from "../test/helpers";

afterEach(() => {
  document.body.innerHTML = "";
});

const pressed = (host: HTMLElement) =>
  getAllByRole(host, "button")
    .filter((b) => b.getAttribute("aria-pressed") === "true")
    .map((b) => b.textContent);

describe("FigureSwitcher", () => {
  it("offers the three figures as a labelled group with the present one pressed", () => {
    const host = mountHost();
    new FigureSwitcher(host, makeState({ figure: "woman" }));
    const group = getByRole(host, "group", { name: "人物" });
    expect(getAllByRole(group, "button").map((b) => b.textContent)).toEqual(["男性", "女性", "骨格"]);
    expect(pressed(host)).toEqual(["女性"]);
    expect(getByRole(host, "status").textContent).toBe("");
  });

  it("asks for a figure on click and says when it is on its way", async () => {
    const host = mountHost();
    const state = makeState();
    new FigureSwitcher(host, state);
    await userEvent.click(getByRole(host, "button", { name: "骨格" }));
    expect(state.get("figure")).toBe("skeleton");
    expect(pressed(host)).toEqual(["骨格"]);

    state.set("figureStatus", "loading");
    expect(getByRole(host, "status").textContent).toContain("読み込んでいます");
    expect(getByRole(host, "group").getAttribute("aria-busy")).toBe("true");
    state.set("figureStatus", "shown");
    expect(getByRole(host, "status").textContent).toBe("");
    expect(getByRole(host, "group").getAttribute("aria-busy")).toBe("false");
  });

  it("presses none while the plain figure stands in, so that any of them can be tried again", async () => {
    const host = mountHost();
    const state = makeState({ figure: null, figureStatus: "failed" });
    new FigureSwitcher(host, state);
    expect(pressed(host)).toEqual([]);
    expect(getByRole(host, "status").textContent).toContain("読み込めませんでした");
    await userEvent.click(getByRole(host, "button", { name: "男性" }));
    expect(state.get("figure")).toBe("man");
  });
});
