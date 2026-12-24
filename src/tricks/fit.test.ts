import { describe, expect, it } from "vitest";
import { Fit } from "./fit";

describe("Fit", () => {
  it("meets demands that agree with each other exactly", () => {
    // Falling freely from 1 to 0 in four steps: every bend is the same.
    const fit = new Fit(5);
    fit.ask([[0, 1]], 1, 1);
    fit.ask([[4, 1]], 0, 1);
    for (let i = 1; i < 4; i++) fit.ask([[i - 1, 1], [i, -2], [i + 1, 1]], -0.1, 1);
    const x = fit.solve();
    [1, 0.9, 0.7, 0.4, 0].forEach((v, i) => expect(x[i]).toBeCloseTo(v, 6));
  });

  it("weighs demands that contradict each other", () => {
    const fit = new Fit(1);
    fit.ask([[0, 1]], 0, 1);
    fit.ask([[0, 1]], 4, 3);
    expect(fit.solve()[0]).toBeCloseTo(3, 6);
  });

  it("finds a value that holds for many frames together with the frames", () => {
    // Every frame lies a known distance from one spot, and one of them is given.
    const n = 6;
    const fit = new Fit(n, 1);
    for (let i = 0; i < n; i++) fit.ask([[i, 1], [n, -1]], i, 2);
    fit.ask([[2, 1]], 10, 5);
    const x = fit.solve();
    expect(x[n]).toBeCloseTo(8, 5);
    for (let i = 0; i < n; i++) expect(x[i]).toBeCloseTo(8 + i, 5);
  });
});
