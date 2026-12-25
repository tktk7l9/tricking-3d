import type { Axis, TrickCategory, TrickMeta } from "../tricks/catalog";
import type { Spin } from "./handedness";

// Axis convention (see catalog.ts): x = lateral, y = vertical, z = forward.
const AXIS_LABEL: Record<Axis, string> = {
  x: "X 軸（左右・宙返り）",
  y: "Y 軸（縦・ひねり）",
  z: "Z 軸（前後・側転）",
};

export function axisLabel(a: Axis | undefined): string {
  return a ? AXIS_LABEL[a] : "なし";
}

const TAKEOFF_LABEL: Record<TrickMeta["landing"], string> = {
  both: "両足",
  left: "左足",
  right: "右足",
  chair: "チェアフリーズ",
  seat: "座りポーズ",
};

/** Label for a takeoff leg, or for the leg or the hold a trick ends on. */
export function takeoffLabel(t: TrickMeta["landing"]): string {
  return TAKEOFF_LABEL[t];
}

export const CATEGORY_LABEL: Record<TrickCategory, string> = {
  kick: "キック",
  flip: "フリップ",
  twist: "ツイスト",
  transition: "トランジション",
  power: "パワームーブ",
};

export function categoryLabel(c: TrickCategory): string {
  return CATEGORY_LABEL[c];
}

/**
 * Accessible name of the 3D canvas. A screen reader cannot see the scene, so the
 * name says which trick is playing, and for which side; the info panel holds
 * the description.
 */
export function sceneLabel(meta: Pick<TrickMeta, "nameJp" | "nameEn">, spin: Spin): string {
  return `${meta.nameJp}（${meta.nameEn}）の3Dアニメーション、${SPIN_LABEL[spin]}`;
}

export const SPIN_LABEL: Record<Spin, string> = {
  left: "左回り",
  right: "右回り",
};
