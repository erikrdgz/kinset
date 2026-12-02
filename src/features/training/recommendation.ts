import { findExercise, assumedEquipment } from "../../domain/exercises";
import type { Profile } from "../../domain/legacy";
import { levelFloor, type TrainingLevel } from "../../domain/progression";
import { setsForRole } from "../../domain/volume";
import type { Journal } from "../../domain/schema";
import { planSchema, type WorkoutPlan, type PlanEntry } from "../../plans";
import { buildPlan } from "./planBuilder";
import { matchPublishedPrograms, NIPPARD_MINIMALIST, TRAINING_SOURCE, type PublishedProgramMatch } from "./programCatalog";

export { TRAINING_SOURCE };

/** Frozen fallback for existing journals without a saved plan. New setup uses recommendPlan.
 * Authored starter templates, not reproductions of paid programs.
 * Schedule chooses the split, equipment chooses movements, experience chooses starting
 * volume, and goal changes rep emphasis. The same inputs always produce the same plan.
 */
export function legacyStarterPlan(profile: Profile) {
  const gym = profile.equipment === "Full gym";
  const body = profile.equipment === "Bodyweight";
  const strength = profile.goal === "Build strength";
  const simple = profile.goal === "Build consistency";
  const beginner = profile.experience === "New to lifting";
  const sets = beginner || simple ? 2 : 3;
  const split = profile.days >= 4 && !body;
  const upperA = gym ? ["dbbench", "pulldown", "machineshoulderpress", "cablerow", "curl"] : ["floor", "row", "press", "reversefly", "curl"];
  const upperB = gym ? ["inclinedbpress", "cablerow", "pulldown", "lateral", "tricepskickback"] : ["closefloor", "bentrow", "press", "lateral", "hammer"];
  const lowerA = gym ? ["legpress", "rdl", "legcurl", "dbcalf", "deadbug"] : ["goblet", "rdl", "split", "dbcalf", "deadbug"];
  const lowerB = gym ? ["goblet", "legcurl", "lunge", "dbcalf", "bird"] : ["sumo", "rdl", "lunge", "dbcalf", "bird"];
  const fullA = body ? ["squat", "pushup", "bridge", "bird"] : [gym ? "legpress" : "goblet", gym ? "dbbench" : "floor", gym ? "pulldown" : "row", "rdl", "deadbug"];
  const fullB = body ? ["lunge", "kneepushup", "goodmorning", "deadbug"] : ["rdl", "press", gym ? "cablerow" : "bentrow", "split", "bird"];
  const templates = split
    ? [{ name: "Upper A", ids: upperA }, { name: "Lower A", ids: lowerA }, { name: "Upper B", ids: upperB }, { name: "Lower B", ids: lowerB }]
    : [{ name: "Full body A", ids: fullA }, { name: "Full body B", ids: fullB }];
  const available = assumedEquipment(profile.equipment);
  const entry = (id: string, index: number): PlanEntry => {
    const exercise = findExercise(id);
    if (!exercise || exercise.requires.some(item => !available.has(item))) throw new Error(`Starter exercise unavailable: ${id}`);
    const lowerReps = strength && !body && index < 2 && !beginner;
    return { exerciseId: id, sets, repsMin: lowerReps ? 6 : exercise.defaultReps.min, repsMax: lowerReps ? 8 : exercise.defaultReps.max };
  };
  const name = split ? "Upper / lower" : "Full body";
  const plan: WorkoutPlan = {
    id: `starter-${profile.equipment}-${profile.days}-${profile.goal}-${profile.experience}`,
    name,
    days: templates.map((t, i) => ({ id: `day-${i}`, name: t.name, entries: (simple ? t.ids.slice(0, 4) : t.ids).map(entry) })),
  };
  return {
    plan,
    reason: split ? "Alternate upper and lower body across your training days." : "Alternate two workouts that train your whole body.",
    emphasis: strength && !body && !beginner ? "Lower rep targets on the first two lifts emphasize strength." : simple ? "Two sets per exercise keep the starting workload manageable." : beginner ? "Start with two sets per exercise while you learn the movements." : "Three sets per exercise give you a repeatable starting workload.",
    note: body ? "This equipment-free plan has no loaded pulling exercise. Add dumbbells or gym access to train your back with resistance." : profile.goal === "Body recomposition" || profile.goal === "Support getting leaner" ? "Strength training supports building muscle. Changes in body fat also depend on nutrition; this plan does not prescribe a diet." : null,
  };
}

/** Only flag an observed absence, never infer recovery or an ideal set ratio. */
export function coverageNote(entries: { exerciseId: string }[]) {
  if (entries.length < 3) return null;
  const groups = entries.map(e => findExercise(e.exerciseId)?.browseGroup);
  const upper = groups.some(g => g && ["Chest", "Back", "Shoulders", "Arms"].includes(g));
  const lower = groups.includes("Legs");
  if (lower && !upper) return "Add an upper-body push and pull to balance this week.";
  if (upper && !lower) return "Add a squat or lunge and a hip hinge to balance this week.";
  if (upper && !groups.includes("Back")) return "Add a row or pulldown to include your back this week.";
  return null;
}


export type Recommendation = {
  plan: WorkoutPlan;
  reason: string;
  published: PublishedProgramMatch[];
  /**
   * How many distinct routines today's generators can offer these answers, and which
   * one this is. Setup's "Show me another plan" steps through them. The count is
   * genuinely small right now — one program family per equipment bucket — so the
   * control hides itself at 1 rather than re-serving the same plan as if it were new.
   */
  variant: number;
  variantCount: number;
};

/** One coherent gym routine, redistributed using the author's 2/3/4-day split.
 * Changes from the public routine are explicit in the saved origin, never attributed
 * to the author. Prescriptions are bounded editorial choices, not generated text.
 */
function minimalist(profile: Profile): WorkoutPlan {
  const newLifter = profile.experience === "New to lifting";
  const returning = profile.experience === "Getting back into it";
  const muscle = ["Build muscle", "Body recomposition", "Support getting leaner"].includes(profile.goal);
  const strength = profile.goal === "Build strength" && !newLifter && !returning;
  const volume = muscle && !newLifter && !returning ? 3 : 2;
  const e = (exerciseId: string, sets: number, repsMin: number, repsMax: number): PlanEntry => ({ exerciseId, sets, repsMin, repsMax });
  // Keep the public routine's movement order, including both pulling directions,
  // a hinge and a knee-flexion movement; no unbounded muscle-group substitutions.
  const upperA = [e("dbbench", volume, strength ? 4 : 8, strength ? 6 : 10), e("pulldown", volume, 10, 12), e("overheadcableextension", 2, 12, 15), e("lateral", 2, 12, 15)];
  const lowerA = [e("rdl", volume, 8, 10), e("dbsplit", volume, 8, 10), e("dbcalf", 2, 12, 15)];
  const upperB = [e("inclinedbpress", volume, 10, 12), e("chestsupportedrow", volume, 10, 12), e("curl", 2, 12, 15)];
  const lowerB = [e("legpress", volume, strength ? 4 : 8, strength ? 6 : 10), e("legcurl", 2, 10, 12), e("cablecrunch", 2, 12, 15)];
  const fullA = [upperA[0], lowerA[0], upperA[1], lowerA[1], upperA[2], upperA[3], lowerA[2]];
  const fullB = [lowerB[0], upperB[0], upperB[1], lowerB[1], upperB[2], lowerB[2]];
  const frequency = Math.min(4, profile.days);
  const days = frequency === 4
    ? [{ name: "Upper A", entries: upperA }, { name: "Lower A", entries: lowerA }, { name: "Upper B", entries: upperB }, { name: "Lower B", entries: lowerB }]
    : frequency === 3
      ? [{ name: "Full body", entries: fullA }, { name: "Upper", entries: upperB }, { name: "Lower", entries: lowerB }]
      : [{ name: "Full body A", entries: fullA }, { name: "Full body B", entries: fullB }];
  return {
    id: `minimalist-v1-${frequency}-${volume}-${strength ? "strength" : "standard"}`,
    name: frequency === 4 ? "Upper / lower" : frequency === 3 ? "Full body + upper / lower" : "Minimalist full body",
    days: days.map((day, index) => ({ ...day, id: `minimalist-${index}` })),
    origin: {
      programId: "nippard-minimalist-adapted", revision: 1, kind: "adapted", author: "Kinset",
      sources: [NIPPARD_MINIMALIST, { title: "Resistance training guidance", author: "ACSM", url: TRAINING_SOURCE }],
      daysPerWeek: frequency,
      schedule: frequency === 4 ? "Upper A, Lower A, rest, Upper B, Lower B, rest, rest." : frequency === 3 ? "Full body, rest, Upper, Lower, then recovery days." : "Alternate A and B with at least a rest day between workouts.",
      progression: "Keep a weight until every working set reaches the top of its rep range with controlled form. Then use the smallest available increase and work up from the lower end again.",
      effort: newLifter ? "Finish with about 3 reps still possible while learning each lift." : returning ? "Start with about 3 reps still possible as you rebuild your routine." : "Finish most sets with about 1–2 reps still possible.",
      changes: [
        "Kinset adaptation of the public minimalist routine. The full-body, three-day hybrid and four-day upper/lower layouts follow the source's split options.",
        "Split squats replace step-ups; leg press replaces hack squat; incline dumbbell press replaces Smith press; dumbbell curls and calf raises replace EZ-bar curls and toe presses. Chest-supported rows and dumbbell lateral raises use the source's suggested alternatives.",
        `Straight sets replace back-off sets, supersets, drop sets and myo-reps. Main movements use ${volume} sets; accessories use 2. Pulldowns use a single grip.`,
        strength ? "Bench press and leg press use 4–6 reps for strength practice; the source's mixed heavy/back-off prescription is simplified." : "Bench press and leg press use 8–10 reps instead of the source's heavy/back-off pairing.",
        "Progression and reps-in-reserve guidance are Kinset's. Muscle building and recomposition share the same lifting plan.",
      ],
    },
  };
}

/** The adapted gym routine, described for setup. */
function adaptedRoutine(profile: Profile) {
  const plan = minimalist(profile);
  const returning = ["New to lifting", "Getting back into it"].includes(profile.experience);
  return {
    plan,
    reason: `${plan.origin!.daysPerWeek} days a week. ${returning ? "Two working sets per exercise to start." : profile.goal === "Build strength" ? "Heavier targets on bench and leg press." : profile.goal === "Build consistency" ? "Two working sets keep the sessions focused." : "Three sets on the main lifts, two on accessories."}`,
  };
}

/** The Kinset-authored foundation, available for every equipment answer. */
function foundationRoutine(profile: Profile) {
  const original = legacyStarterPlan(profile).plan;
  const ceiling = profile.equipment === "Bodyweight" ? 3 : 4;
  const frequency = Math.max(1, Math.min(profile.days, ceiling));
  const split = profile.days >= 4 && profile.equipment !== "Bodyweight";
  // Name the routine after the equipment it actually programs. legacyStarterPlan picks
  // gym movements for a gym answer, so calling that plan "Dumbbell" misdescribed it.
  const label = profile.equipment === "Bodyweight" ? "Bodyweight" : profile.equipment === "Full gym" ? "Gym" : "Dumbbell";
  const plan: WorkoutPlan = {
    ...original,
    id: `foundation-v1-${original.id}`,
    name: profile.equipment === "Bodyweight" ? "Bodyweight foundation" : `${label} ${split ? "upper / lower" : "full body"}`,
    origin: {
      programId: "kinset-foundation", revision: 1, kind: "kinset", author: "Kinset",
      sources: [{ title: "Resistance training guidance", author: "ACSM", url: TRAINING_SOURCE }],
      changes: ["Kinset-authored routine informed by ACSM guidance; exercise selection and rep targets are Kinset's.", ...(profile.equipment === "Bodyweight" ? ["This equipment-free routine has no loaded pulling movement. Dumbbells or gym access add back-training options."] : [])],
      daysPerWeek: frequency,
      schedule: split ? "Upper A, Lower A, rest, Upper B, Lower B, rest, rest." : "Alternate A and B on your training days, with recovery between sessions.",
      progression: "Reach the top of the rep range on every set before increasing the weight. For bodyweight movements, build reps first, then choose a more challenging variation in the exercise menu.",
      effort: "Use controlled reps and finish with about 2–3 reps still possible.",
    },
  };
  return { plan, reason: `${frequency} ${frequency === 1 ? "day" : "days"} a week. ${profile.equipment === "Bodyweight" ? "No weights needed." : profile.equipment === "Full gym" ? "Machines and free weights." : "Dumbbells, no weight bench needed."}` };
}

/** The slot-built routine, described for setup. */
function builtRoutine(profile: Profile, level: TrainingLevel) {
  const built = buildPlan(profile, level);
  const sets = setsForRole[level];
  return {
    plan: built.plan,
    reason: `${built.daysPerWeek} ${built.daysPerWeek === 1 ? "day" : "days"} a week. ${sets.compound} sets on the main lifts, ${sets.isolation} on accessories.`,
    built,
  };
}

/**
 * Every routine today's generators can build for these answers, best match first.
 *
 * The slot-built routine leads, because it is the only one whose volume is derived rather
 * than asserted; the two hand-authored routines stay as alternatives rather than being
 * deleted, since journals already reference them.
 */
export function planVariants(profile: Profile, level: TrainingLevel = levelFloor[profile.experience]) {
  const authored = profile.equipment === "Full gym" && profile.days >= 2
    ? [adaptedRoutine(profile), foundationRoutine(profile)]
    : [foundationRoutine(profile)];
  return [builtRoutine(profile, level), ...authored];
}

/** No arbitrary cross-product of exercises. Equipment gates a program family;
 * days distribute its workouts; experience and goal choose a documented workload.
 */
export function recommendPlan(profile: Profile, variant = 0, level?: TrainingLevel): Recommendation {
  const variants = planVariants(profile, level);
  const index = ((variant % variants.length) + variants.length) % variants.length;
  return {
    ...variants[index],
    published: matchPublishedPrograms(profile),
    variant: index,
    variantCount: variants.length,
  };
}

/** Selecting a suggestion never overwrites another routine or the active workout.
 * Re-selecting the same unedited recommendation resumes its existing rotation.
 */
export function useRecommendedPlan(journal: Journal, suggestion: WorkoutPlan): Journal {
  const plans = journal.plans ?? [];
  // Normalize key order through the schema: a reloaded journal and an in-memory
  // suggestion otherwise serialize differently despite identical prescriptions.
  const signature = (value: WorkoutPlan) => {
    const { name, days, origin } = planSchema.parse(value);
    return JSON.stringify({ name, days, origin });
  };
  const suggestedSignature = signature(suggestion);
  const existing = plans.find(plan => !plan.origin?.edited
    && plan.origin?.programId === suggestion.origin?.programId
    && plan.origin?.revision === suggestion.origin?.revision
    && signature(plan) === suggestedSignature);
  return {
    ...journal,
    plans: existing ? plans : [...plans, structuredClone(suggestion)],
    activePlanId: existing?.id ?? suggestion.id,
  };
}
