import { describe, expect, it } from "vitest";
import { activeSeconds, runDistance } from "../../domain/running";
import { createRunLog } from "./manualRun";

const now = new Date("2026-11-30T18:00:00Z");

describe("completed run logging", () => {
  it("saves time alone without inventing a distance or route", () => {
    const activity = createRunLog("run", "30", "", "mi", now);
    expect(activity).toMatchObject({ source:"manual", status:"finished", manualSeconds:1800, samples:[], foregroundOnly:false, startedAt:"2026-11-30T17:30:00.000Z", finishedAt:now.toISOString() });
    expect(activity.manualDistance).toBeUndefined();
    expect(activeSeconds(activity)).toBe(1800);
  });
  it("preserves walks and converts an optional distance", () => {
    const activity = createRunLog("walk", "12.5", "1", "mi", now);
    expect(activity.type).toBe("walk");
    expect(activity.title).toBe("Walk");
    expect(runDistance(activity)).toBeCloseTo(1609.344);
    expect(activeSeconds(activity)).toBe(750);
    expect(runDistance(createRunLog("run", "30", "5", "km", now))).toBe(5000);
  });
  it.each(["", " ", "0", "-1", "Infinity", "NaN", "1441"])("rejects invalid duration %j", value => {
    expect(() => createRunLog("run", value, "", "mi", now)).toThrow(RangeError);
  });
  it.each(["0", "-1", "Infinity", "NaN"])("rejects invalid entered distance %j", value => {
    expect(() => createRunLog("run", "30", value, "mi", now)).toThrow(RangeError);
  });
});
