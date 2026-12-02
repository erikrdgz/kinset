import { z } from "zod";
import { demoIds } from "./motion/catalog";
import { findExercise } from "./domain/exercises";
import {
  program,
  shuffledProgram,
  startingSets,
  type Profile,
  type Session,
  type State,
} from "./domain/legacy";
const entrySchema = z
  .object({
    exerciseId: z
      .string()
      .refine(
        (id) => findExercise(id)?.role === "strength",
        "Choose an exercise from the library.",
      ),
    sets: z.number().int().min(1).max(10),
    repsMin: z.number().int().min(1),
    repsMax: z.number().int().min(1),
  })
  .refine(
    (e) => e.repsMax >= e.repsMin,
    "Maximum reps must be at least the minimum.",
  );
/** Snapshot provenance with the plan so catalog updates cannot rewrite its origin. */
export const planOriginSchema = z.object({
  programId: z.string().min(1),
  revision: z.number().int().positive(),
  kind: z.enum(["adapted", "kinset"]),
  author: z.string().min(1),
  sources: z.array(z.object({ title: z.string(), author: z.string(), url: z.url().refine(url => url.startsWith("https://")) })).min(1),
  changes: z.array(z.string()),
  daysPerWeek: z.number().int().min(1).max(7),
  /**
   * The training level this plan was built for, when a generator built it for one.
   *
   * Stored rather than derived because it is the only way to tell that a saved plan has
   * fallen behind its owner: the level a lifter has NOW comes from the journal, and the
   * level their plan was WRITTEN for has to come from the plan. Absent on the two
   * hand-authored routines and on anything the user built themselves, which is exactly
   * what keeps the rebuild from touching a plan it did not write.
   *
   * The level names are repeated here rather than imported: plans.ts is imported by the
   * journal schema, which progression.ts reads, so importing them would close a cycle.
   * `assertLevelsMatch` in planBuilder.ts keeps the two lists honest.
   */
  level: z.enum(["novice", "developing", "intermediate", "advanced"]).optional(),
  schedule: z.string(),
  progression: z.string(),
  effort: z.string(),
  edited: z.boolean().optional(),
});
export const planSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().trim().min(1, "Name your plan.").max(60),
    origin: planOriginSchema.optional(),
    days: z
      .array(
        z.object({
          id: z.string().min(1),
          name: z.string().trim().min(1, "Name each workout day.").max(50),
          entries: z
            .array(entrySchema)
            .min(1, "Add at least one exercise to every day.")
            .max(20)
            .refine(
              (entries) =>
                new Set(entries.map((e) => e.exerciseId)).size ===
                entries.length,
              "An exercise can appear only once per day.",
            ),
        }),
      )
      .min(1)
      .max(7),
  })
  .refine(
    (p) => new Set(p.days.map((d) => d.id)).size === p.days.length,
    "Day identifiers must be unique.",
  );
export type WorkoutPlan = z.infer<typeof planSchema>;
export type PlanDay = WorkoutPlan["days"][number];
export type PlanEntry = PlanDay["entries"][number];
export function defaultEntry(exerciseId: string): PlanEntry {
  const exercise = findExercise(exerciseId);
  if (!exercise || exercise.role !== "strength")
    throw new Error(`No strength prescription is available for ${exerciseId}.`);
  return {
    exerciseId,
    sets: 3,
    repsMin: exercise.defaultReps.min,
    repsMax: exercise.defaultReps.max,
  };
}
export function newPlan(): WorkoutPlan {
  return {
    id: crypto.randomUUID(),
    name: "",
    days: [{ id: crypto.randomUUID(), name: "Day 1", entries: [] }],
  };
}
export function foundationPlan(p: Profile): WorkoutPlan {
  return {
    id: crypto.randomUUID(),
    name: "My foundation",
    days: Array.from({ length: p.days }, (_, i) => ({
      id: crypto.randomUUID(),
      name: `Full body ${String.fromCharCode(65 + i)}`,
      entries: program(p, i).map((e) => ({
        ...defaultEntry(e.id),
        sets: startingSets(p.experience),
      })),
    })),
  };
}
export function targetReps(entry: PlanEntry) {
  return entry.repsMin === entry.repsMax
    ? String(entry.repsMin)
    : `${entry.repsMin}–${entry.repsMax}`;
}
export function nextWorkout(data: State) {
  const custom = data.plans?.find((p) => p.id === data.activePlanId);
  if (custom && custom.days.length) {
    const index = (data.planProgress?.[custom.id] || 0) % custom.days.length;
    const day = custom.days[index];
    return {
      name: day.name,
      planName: custom.name,
      planId: custom.id,
      dayId: day.id,
      entries: day.entries,
    };
  }
  const p = data.profile!;
  return {
    name: `Full body ${data.sessions.length % 2 ? "B" : "A"}`,
    planName: `${p.days}-day foundation`,
    planId: undefined,
    dayId: undefined,
    entries: (data.demoSeed === undefined
      ? program(p, data.sessions.length)
      : shuffledProgram(p, data.demoSeed, data.sessions.length, (id) =>
          demoIds.has(id),
        )
    ).map((e) => ({
      ...defaultEntry(e.id),
      sets: startingSets(p.experience),
    })),
  };
}
export function startWorkout(
  p: Profile,
  workout: ReturnType<typeof nextWorkout>,
): Session {
  return {
    id: crypto.randomUUID(),
    name: workout.name,
    planId: workout.planId,
    dayId: workout.dayId,
    planName: workout.planName,
    startedAt: new Date().toISOString(),
    unit: p.unit,
    entries: workout.entries.map((e) => ({
      exerciseId: e.exerciseId,
      targetReps:
        targetReps(e) +
        (findExercise(e.exerciseId)?.measurement.perSide
          ? " / side"
          : ""),
      sets: Array.from({ length: e.sets }, () => ({
        id: crypto.randomUUID(),
        reps: 0,
        weight: 0,
        done: false,
      })),
    })),
  };
}
export function advancePlan(data: State, finished: Session) {
  if (!finished.planId) return data.planProgress;
  const plan = data.plans?.find((p) => p.id === finished.planId);
  if (!plan) return data.planProgress;
  const day = plan.days.findIndex((d) => d.id === finished.dayId);
  return {
    ...data.planProgress,
    [plan.id]:
      ((day >= 0 ? day : data.planProgress?.[plan.id] || 0) + 1) %
      plan.days.length,
  };
}
