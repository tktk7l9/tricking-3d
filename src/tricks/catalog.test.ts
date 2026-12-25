import { describe, expect, it } from "vitest";
import { DEFAULT_TRICK_ID, TRICKS, getTrick } from "./catalog";
import { MAN } from "./body";
import { TRICK_FACTORIES, buildClipFor } from "./animations/index";

describe("trick catalog", () => {
  it("lists 221 tricks with unique ids and non-empty names", () => {
    expect(TRICKS).toHaveLength(221);
    const ids = TRICKS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of TRICKS) {
      expect(t.nameJp).not.toBe("");
      expect(t.nameEn).not.toBe("");
      expect(t.description.length).toBeGreaterThan(10);
      expect(t.duration).toBeGreaterThan(0);
    }
  });

  it("keeps every keypoint list sorted from 0 to 1 with a landing before the recovery at the end", () => {
    for (const t of TRICKS) {
      const ts = t.keypoints.map((k) => k.t);
      expect(ts[0]).toBe(0);
      expect(ts[ts.length - 1]).toBe(1);
      for (let i = 1; i < ts.length; i++) expect(ts[i]).toBeGreaterThan(ts[i - 1]);
      const labels = t.keypoints.map((k) => k.label);
      const last = labels[labels.length - 1];
      if (t.category === "power") {
        // In through the NY, and out with a freeze or a pose that is held.
        expect(labels.slice(0, 5), t.id).toEqual(["構え", "右足を交差させて踏み出す", "腕を振り上げてNYの構え", "右手をつく", "左手をつく"]);
        expect(last, t.id).toMatch(t.landing === "chair" ? /チェアフリーズ/ : /ポーズ$/);
        continue;
      }
      const landings = labels.filter((l) => /着地|接地/.test(l));
      expect(landings.length, t.id).toBeGreaterThan(0);
      // A trick that ends on one leg holds the landing; the others stand up out of it.
      if (!landings.includes(last)) expect(last, t.id).toMatch(/^立ち上がる/);
    }
  });

  it("resolves every prerequisite to another trick in the catalogue, each listed once", () => {
    const ids = new Set(TRICKS.map((t) => t.id));
    for (const t of TRICKS) {
      const prerequisites = t.prerequisites ?? [];
      if (t.prerequisites) expect(prerequisites.length, `${t.id}: leave an empty list out`).toBeGreaterThan(0);
      expect(new Set(prerequisites).size, `${t.id}: duplicates`).toBe(prerequisites.length);
      for (const p of prerequisites) {
        expect(ids.has(p), `${t.id} -> ${p}`).toBe(true);
        expect(p, `${t.id} lists itself`).not.toBe(t.id);
      }
    }
  });

  it("forms a progression without loops, so every trick traces back to a basic trick", () => {
    const state = new Map<string, "visiting" | "done">();
    const visit = (id: string, path: string[]) => {
      expect(state.get(id), `loop: ${[...path, id].join(" -> ")}`).not.toBe("visiting");
      if (state.get(id) === "done") return;
      state.set(id, "visiting");
      for (const p of getTrick(id).prerequisites ?? []) visit(p, [...path, id]);
      state.set(id, "done");
    };
    for (const t of TRICKS) visit(t.id, []);
    // The most basic tricks have nothing before them.
    for (const id of ["cheat-kick", "pop-kick", "back-flip", "front-flip", "cartwheel", "scoot", "side-flip"]) {
      expect(getTrick(id).prerequisites, id).toBeUndefined();
    }
  });

  it("getTrick returns the entry or throws for unknown ids", () => {
    expect(getTrick("back-flip").nameJp).toBe("バク宙");
    expect(getTrick(DEFAULT_TRICK_ID).id).toBe(DEFAULT_TRICK_ID);
    expect(() => getTrick("nope")).toThrow(/unknown trick: nope/);
  });

  it("has an animation for every trick and no orphan animations", () => {
    const ids = TRICKS.map((t) => t.id).sort();
    expect(Object.keys(TRICK_FACTORIES).sort()).toEqual(ids);
    expect(() => buildClipFor("nope", MAN)).toThrow(/no animation factory/);
  });

  it("animation clip durations agree with the catalog so the timeline and player stay in sync", () => {
    for (const t of TRICKS) expect(TRICK_FACTORIES[t.id]().clipDuration, t.id).toBeCloseTo(t.duration, 6);
    const clip = buildClipFor("back-flip", MAN);
    expect(clip.name).toBe("back-flip");
    expect(clip.duration).toBeCloseTo(getTrick("back-flip").duration, 6);
    expect(clip.tracks.length).toBeGreaterThan(0);
  });
});
