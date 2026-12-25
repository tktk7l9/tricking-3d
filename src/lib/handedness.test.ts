// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { TRICKS, getTrick } from "../tricks/catalog";
import { loadSpin, mirrorText, saveSpin, trickForSpin } from "./handedness";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("mirrorText", () => {
  it("swaps left and right, and the direction of the turn", () => {
    expect(mirrorText("左足で踏み切り、右肩越しに見る")).toBe("右足で踏み切り、左肩越しに見る");
    expect(mirrorText("左回りの人なら左足")).toBe("右回りの人なら右足");
    expect(mirrorText("反時計回りに回る")).toBe("時計回りに回る");
    expect(mirrorText("時計回りに回る")).toBe("反時計回りに回る");
  });

  it("leaves both sides together as they are", () => {
    expect(mirrorText("左右の腕を締める")).toBe("左右の腕を締める");
  });

  it("gives back the original when applied twice, for every trick", () => {
    for (const trick of TRICKS) {
      expect(mirrorText(mirrorText(trick.description))).toBe(trick.description);
    }
  });
});

describe("trickForSpin", () => {
  it("returns the catalogue entry for the side it was written for", () => {
    const trick = getTrick("butterfly-twist");
    expect(trickForSpin(trick, "left")).toBe(trick);
  });

  it("mirrors legs and texts, and nothing else", () => {
    const trick = getTrick("butterfly-twist");
    const mirrored = trickForSpin(trick, "right");
    expect([mirrored.takeoff, mirrored.landing]).toEqual(["right", "right"]);
    expect(mirrored.keypoints.map((kp) => kp.t)).toEqual(trick.keypoints.map((kp) => kp.t));
    const labels = mirrored.keypoints.map((kp) => kp.label);
    expect(labels).toContain("右へ回り込む助走");
    expect(labels).toContain("右足踏切・胸を床へ");
    expect({ ...mirrored, takeoff: "", landing: "", description: "", keypoints: [] }).toEqual({
      ...trick,
      takeoff: "",
      landing: "",
      description: "",
      keypoints: [],
    });
  });

  it("keeps both feet as both feet and turns the right leg into the left one", () => {
    expect(trickForSpin(getTrick("back-flip"), "right").takeoff).toBe("both");
    expect(trickForSpin(getTrick("cheat-kick"), "right").takeoff).toBe("left");
    expect(trickForSpin(getTrick("windmill"), "right").landing).toBe("chair");
  });
});

describe("the remembered side", () => {
  it("is left until right is chosen", () => {
    expect(loadSpin()).toBe("left");
    saveSpin("right");
    expect(loadSpin()).toBe("right");
    saveSpin("left");
    expect(loadSpin()).toBe("left");
  });

  it("falls back to left when storage is blocked", () => {
    const blocked = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, clear: () => {} });
    expect(() => saveSpin("right")).not.toThrow();
    expect(loadSpin()).toBe("left");
  });
});
