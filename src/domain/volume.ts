/**
 * How much work a plan prescribes, and for whom.
 *
 * This replaces three rules that disagreed with each other: `startingSets` in
 * `legacy.ts` (2/3/4, and never actually called during signup), `minimalist`'s local
 * `volume` (2 or 3), and `legacyStarterPlan`'s `sets` (2 or 3). Between them they
 * produced plans giving each muscle about four working sets a week, against a
 * literature band of roughly 10–20. There is one rule here now.
 *
 * Two numbers decide everything: what each kind of slot is worth at a given level, and
 * how much work one session is allowed to contain. The second is the honest constraint
 * — weekly targets are easy to assert and meaningless if meeting them takes ninety
 * minutes a day.
 */
import { findExercise, type MuscleId } from "./exercises";
import type { WorkoutPlan } from "../plans";
import type { TrainingLevel } from "./progression";

/**
 * What a slot is doing in the session.
 *
 * `compound` is the multi-joint movement the session is built around. `secondary` is a
 * second movement for the same pattern family, usually supported or machine-based.
 * `isolation` is single-joint work.
 *
 * The distinction is not decoration: arms are *supporting* muscles on every press and
 * row in the catalogue, never primary, so direct arm volume exists only where an
 * isolation slot puts it. That is also why a beginner is not given skull crushers and
 * an advanced lifter is — not as a reward, but because at four working sets a week
 * there is nothing left over to spend on single-joint work, and at sixteen there is.
 */
export type SlotRole = "compound" | "secondary" | "isolation";

/** Working sets a slot is worth. */
export const setsForRole: Record<TrainingLevel, Record<SlotRole, number>> = {
  novice: { compound: 3, secondary: 2, isolation: 2 },
  developing: { compound: 3, secondary: 3, isolation: 2 },
  intermediate: { compound: 4, secondary: 3, isolation: 3 },
  advanced: { compound: 4, secondary: 4, isolation: 3 },
};

/**
 * The most working sets one session may contain. Past roughly this many you are not
 * training harder, you are padding — and the session stops fitting in a real evening.
 *
 * These are deliberately generous at the top. A four-day upper/lower cannot reach the
 * intermediate weekly targets on twenty sets a session: the first draft of this file said
 * twenty, and the plans it produced quietly dropped every arm, side-delt and rear-delt
 * slot to stay under it. An upper day of eight movements at three or four sets is what
 * published intermediate routines actually prescribe, so that is what the budget allows.
 */
export const sessionBudget: Record<TrainingLevel, number> = {
  novice: 16,
  developing: 20,
  intermediate: 24,
  advanced: 28,
};

/**
 * Muscles with a weekly target, split by how volume reaches them.
 *
 * `major` are driven by the compounds every template already contains. `minor` are
 * reached mostly by isolation, and their targets are lower because the figures here
 * count DIRECT sets only — a set counts for a movement's primary muscles, never its
 * supporting ones. Biceps on a row and triceps on a press are real work that these
 * numbers deliberately do not claim credit for.
 */
export const majorMuscles: MuscleId[] = ["pecs", "lats", "midback", "quadriceps", "hamstrings", "glutes"];
export const minorMuscles: MuscleId[] = ["frontDelts", "sideDelts", "rearDelts", "biceps", "triceps", "calves", "abs"];

/**
 * Weekly direct sets a level is aiming at.
 *
 * The major figures walk up into the 10–20 band the meta-analyses describe rather than
 * starting inside it, because a novice's first month should leave them able to walk.
 * Reaching the top of the band needs more than four sessions a week; the reconciliation
 * in `achievableTargets` is where that shows up instead of being quietly dropped.
 */
export const weeklyTargets: Record<TrainingLevel, { major: number; minor: number }> = {
  novice: { major: 8, minor: 3 },
  developing: { major: 10, minor: 4 },
  intermediate: { major: 14, minor: 6 },
  advanced: { major: 18, minor: 8 },
};

export const targetFor = (level: TrainingLevel, muscle: MuscleId) =>
  majorMuscles.includes(muscle) ? weeklyTargets[level].major
    : minorMuscles.includes(muscle) ? weeklyTargets[level].minor
    : 0;

/**
 * What the week can actually hold, given the budget and the days available.
 *
 * A level's targets are an aim, not a promise: four days at twenty sets cannot deliver
 * eighteen weekly sets to six major muscles at once. Rather than silently under-deliver,
 * this reports the scale factor so a caller can say so.
 */
export function achievableTargets(level: TrainingLevel, days: number) {
  const capacity = sessionBudget[level] * days;
  const demand = majorMuscles.length * weeklyTargets[level].major + minorMuscles.length * weeklyTargets[level].minor;
  // A compound set credits two or three major muscles at once, so capacity buys more
  // muscle-sets than it costs session-sets. 1.6 is the catalogue's measured average
  // primary-muscle count across compound movements, rounded down to stay conservative.
  const effective = capacity * 1.6;
  const scale = Math.min(1, effective / demand);
  return {
    scale,
    major: weeklyTargets[level].major * scale,
    minor: weeklyTargets[level].minor * scale,
    /** True when the level's full targets do not fit in the days the user gave. */
    constrained: scale < 0.95,
  };
}

/**
 * Direct weekly sets a built plan prescribes, per primary muscle.
 *
 * Counts the plan rather than the journal, so a plan can be checked before anyone
 * trains it. Same convention as `workingSetsByMuscle`: one set counts once for each of
 * the movement's primary muscles, and supporting muscles are not counted at all.
 */
export function plannedWeeklySets(plan: WorkoutPlan, daysPerWeek: number) {
  const perCycle = new Map<MuscleId, number>();
  for (const day of plan.days)
    for (const entry of day.entries)
      for (const muscle of findExercise(entry.exerciseId)?.primaryMuscles ?? [])
        perCycle.set(muscle, (perCycle.get(muscle) ?? 0) + entry.sets);

  // The plan's days rotate; a week gets through `daysPerWeek` of them, so a cycle
  // longer or shorter than the week scales accordingly.
  const cycleLength = plan.days.length || 1;
  const weeksPerCycle = cycleLength / daysPerWeek;
  return new Map([...perCycle].map(([muscle, sets]) => [muscle, sets / weeksPerCycle]));
}

/** Working sets in each day, for checking a session against its budget. */
export const setsPerDay = (plan: WorkoutPlan) =>
  plan.days.map(day => day.entries.reduce((total, entry) => total + entry.sets, 0));
