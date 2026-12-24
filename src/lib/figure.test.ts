// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FIGURE, loadFigureId, saveFigureId } from "./figure";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("the chosen figure", () => {
  it("is remembered between visits", () => {
    expect(loadFigureId()).toBe(DEFAULT_FIGURE);
    saveFigureId("skeleton");
    expect(loadFigureId()).toBe("skeleton");
  });

  it("falls back to the default one for a name that is not a figure", () => {
    localStorage.setItem("tricking-3d:figure", "robot");
    expect(loadFigureId()).toBe(DEFAULT_FIGURE);
  });

  it("does without storage when it is blocked", () => {
    const blocked = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    expect(() => saveFigureId("woman")).not.toThrow();
    expect(loadFigureId()).toBe(DEFAULT_FIGURE);
  });
});
