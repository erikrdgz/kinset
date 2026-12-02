import { newRun, type DistanceUnit, type RunActivity } from "../../domain/running";

/** Missing distance stays unknown; duration alone is a valid activity. */
export function createRunLog(type: RunActivity["type"], minutes: string, distance: string, unit: DistanceUnit, now = new Date()): RunActivity {
  const duration = Number(minutes);
  if (!minutes.trim() || !Number.isFinite(duration) || duration <= 0 || duration > 1440)
    throw new RangeError("Enter a time greater than zero, up to 24 hours.");
  const enteredDistance = distance.trim() ? Number(distance) : undefined;
  if (enteredDistance !== undefined && (!Number.isFinite(enteredDistance) || enteredDistance <= 0))
    throw new RangeError("Enter a distance greater than zero, or leave it blank.");
  return {
    ...newRun(type, "manual", new Date(now.getTime() - duration * 60_000)),
    finishedAt: now.toISOString(),
    manualSeconds: duration * 60,
    ...(enteredDistance === undefined ? {} : { manualDistance: enteredDistance * (unit === "km" ? 1000 : 1609.344) }),
  };
}
