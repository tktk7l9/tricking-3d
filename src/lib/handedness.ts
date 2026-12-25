import type { TrickMeta } from "../tricks/catalog";

/** Which way the tricker spins, seen from above: left is counter-clockwise. */
export type Spin = "left" | "right";

/** The catalogue is written and modelled for this side (see catalog.ts). */
export const MODELLED_SPIN: Spin = "left";

const SWAP: Record<string, string> = {
  左: "右",
  右: "左",
  反時計回り: "時計回り",
  時計回り: "反時計回り",
};

/** Swap every left and right in a description. 左右 (both sides) stays as it is. */
export function mirrorText(text: string): string {
  return text.replace(/左右|反時計回り|時計回り|左|右/g, (word) => SWAP[word] ?? word);
}

function mirrorLeg<T extends TrickMeta["landing"]>(leg: T): T | "left" | "right" {
  if (leg === "left") return "right";
  return leg === "right" ? "left" : leg;
}

/** The trick as someone spinning the given way performs it. */
export function trickForSpin(trick: TrickMeta, spin: Spin): TrickMeta {
  if (spin === MODELLED_SPIN) return trick;
  return {
    ...trick,
    takeoff: mirrorLeg(trick.takeoff),
    landing: mirrorLeg(trick.landing),
    description: mirrorText(trick.description),
    keypoints: trick.keypoints.map((kp) => ({ ...kp, label: mirrorText(kp.label) })),
  };
}

const STORAGE_KEY = "tricking-3d:spin";

/** The side chosen on an earlier visit. Storage can be blocked; then it is the modelled one. */
export function loadSpin(): Spin {
  try {
    return localStorage.getItem(STORAGE_KEY) === "right" ? "right" : MODELLED_SPIN;
  } catch {
    return MODELLED_SPIN;
  }
}

export function saveSpin(spin: Spin): void {
  try {
    localStorage.setItem(STORAGE_KEY, spin);
  } catch {
    // Storage is blocked: the choice lasts until the page is closed.
  }
}
