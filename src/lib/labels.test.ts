import { describe, expect, it } from "vitest";
import { axisLabel, categoryLabel, sceneLabel, takeoffLabel } from "./labels";

describe("axisLabel", () => {
  it("explains each axis in plain words", () => {
    expect(axisLabel("x")).toBe("X 軸（左右・宙返り）");
    expect(axisLabel("y")).toBe("Y 軸（縦・ひねり）");
    expect(axisLabel("z")).toBe("Z 軸（前後・側転）");
  });
  it("spells out none instead of a dash when there is no axis", () => {
    expect(axisLabel(undefined)).toBe("なし");
  });
});

describe("takeoffLabel / categoryLabel", () => {
  it("maps enum values to Japanese", () => {
    expect(takeoffLabel("both")).toBe("両足");
    expect(takeoffLabel("left")).toBe("左足");
    expect(takeoffLabel("right")).toBe("右足");
    expect(takeoffLabel("chair")).toBe("チェアフリーズ");
    expect(takeoffLabel("seat")).toBe("座りポーズ");
    expect(categoryLabel("kick")).toBe("キック");
    expect(categoryLabel("flip")).toBe("フリップ");
    expect(categoryLabel("twist")).toBe("ツイスト");
    expect(categoryLabel("transition")).toBe("トランジション");
    expect(categoryLabel("power")).toBe("パワームーブ");
  });
});

describe("sceneLabel", () => {
  it("names the 3D canvas after the trick that is playing", () => {
    const trick = { nameJp: "バク宙", nameEn: "Backflip (Back Tuck)" };
    expect(sceneLabel(trick, "left")).toBe("バク宙（Backflip (Back Tuck)）の3Dアニメーション、左回り");
    expect(sceneLabel(trick, "right")).toBe("バク宙（Backflip (Back Tuck)）の3Dアニメーション、右回り");
  });
});
