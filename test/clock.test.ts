import { describe, expect, it } from "vitest";
import { systemClock } from "../src/clock.js";

describe("systemClock", () => {
  it("returns wall-clock time and sleeps", async () => {
    const before = Date.now();
    expect(systemClock.now()).toBeGreaterThanOrEqual(before);
    await systemClock.sleep(0);
  });
});
