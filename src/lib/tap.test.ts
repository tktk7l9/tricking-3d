import { describe, expect, it } from "vitest";
import { isTap } from "./tap";

describe("isTap", () => {
  const down = { x: 100, y: 100, pointerId: 1 };
  it("accepts a release close to the press", () => {
    expect(isTap(down, { x: 103, y: 104, pointerId: 1 })).toBe(true);
  });
  it("rejects a drag, another finger, and a release without a press", () => {
    expect(isTap(down, { x: 110, y: 100, pointerId: 1 })).toBe(false);
    expect(isTap(down, { x: 100, y: 100, pointerId: 2 })).toBe(false);
    expect(isTap(null, { x: 100, y: 100, pointerId: 1 })).toBe(false);
  });
});
