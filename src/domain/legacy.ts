import { extraExercises } from "../extraExercises";
import type { WorkoutPlan } from "../plans";
import { z } from "zod";
/**
 * Training experience.
 *
 * The old set — "New to training", "Returning", "Consistent" — mixed two different
 * questions: how much lifting you have done, and how reliably you turn up. "Returning"
 * and "Consistent" are not points on the same scale, so people could not place
 * themselves on it. These four are one ladder of lifting history.
 *
 * The old values are still accepted and upgraded in place. They are stored in every
 * existing journal, so rejecting them would fail the parse and quarantine real data
 * over a wording change.
 */
export const experienceLevels = [
  "New to lifting",
  "Getting back into it",
  "Training regularly",
  "Training for years",
] as const;

export type Experience = (typeof experienceLevels)[number];

const retiredExperience: Record<string, Experience> = {
  "New to training": "New to lifting",
  Returning: "Getting back into it",
  Consistent: "Training regularly",
};

const experienceSchema = z.preprocess(
  (value) =>
    typeof value === "string" && value in retiredExperience
      ? retiredExperience[value]
      : value,
  z.enum(experienceLevels),
);

/**
 * How many sets a movement starts with. Experience is only ever a proxy for starting
 * volume, so the mapping lives here rather than being re-derived as a ternary at each
 * call site.
 */
export function startingSets(experience: Experience) {
  if (experience === "New to lifting") return 2;
  if (experience === "Training for years") return 4;
  return 3;
}

export const profileSchema = z.object({
  name: z.string().trim().min(1).max(40),
  goal: z.enum([
    "Build strength",
    "Build consistency",
    "Support getting leaner",
    "Build muscle",
    "Body recomposition",
  ]),
  days: z.coerce.number().int().min(1).max(7),
  equipment: z.enum(["Dumbbells", "Full gym", "Bodyweight"]),
  experience: experienceSchema,
  unit: z.enum(["kg", "lb"]),
  weight: z.union([z.literal(""), z.coerce.number().positive().max(1500)]),
  height: z.union([z.literal(""), z.coerce.number().positive().max(300)]),
  /**
   * Body-fat percentage, self-reported and optional. Bounded to a range a scale or
   * caliper can plausibly produce; "" means not answered, which is a first-class answer
   * rather than a validation failure. Nothing prescribes from it yet — it is recorded so
   * the plan model can use it once we decide what it should mean.
   */
  bodyFat: z
    .union([z.literal(""), z.coerce.number().min(3).max(70)])
    .optional(),
  trainingMode: z.enum(["guided", "custom"]).optional(),
});
export type Profile = z.infer<typeof profileSchema>;
export type Muscle = "Chest" | "Back" | "Shoulders" | "Arms" | "Core" | "Legs";
export type Exercise = {
  id: string;
  name: string;
  muscle: Muscle;
  equipment: Profile["equipment"];
  cue: string;
  reps: string;
};
export const exercises: Exercise[] = [
  ...extraExercises,
  {
    id: "goblet",
    name: "Goblet squat",
    muscle: "Legs",
    equipment: "Dumbbells",
    cue: "Hold one dumbbell at your chest. Lower with control through a comfortable range.",
    reps: "8–10",
  },
  {
    id: "floor",
    name: "Dumbbell floor press",
    muscle: "Chest",
    equipment: "Dumbbells",
    cue: "Lie on your back with knees bent. Press up, then lower until upper arms gently touch the floor.",
    reps: "8–12",
  },
  {
    id: "row",
    name: "Supported dumbbell row",
    muscle: "Back",
    equipment: "Dumbbells",
    cue: "Support one hand on a stable bench. Pull the weight toward your hip without twisting.",
    reps: "8–12 / side",
  },
  {
    id: "rdl",
    name: "Dumbbell Romanian deadlift",
    muscle: "Legs",
    equipment: "Dumbbells",
    cue: "Keep the weights close. Move hips back with a soft bend in your knees.",
    reps: "8–10",
  },
  {
    id: "press",
    name: "Dumbbell shoulder press",
    muscle: "Shoulders",
    equipment: "Dumbbells",
    cue: "Press overhead through a comfortable range, keeping your torso steady.",
    reps: "8–12",
  },
  {
    id: "curl",
    name: "Dumbbell curl",
    muscle: "Arms",
    equipment: "Dumbbells",
    cue: "Keep elbows near your sides. Lift and lower without swinging.",
    reps: "10–12",
  },
  {
    id: "squat",
    name: "Bodyweight squat",
    muscle: "Legs",
    equipment: "Bodyweight",
    cue: "Use a comfortable stance and depth. Keep movement controlled.",
    reps: "8–12",
  },
  {
    id: "pushup",
    name: "Incline push-up",
    muscle: "Chest",
    equipment: "Bodyweight",
    cue: "Use a stable elevated surface. Keep your body in a straight line as you lower and press.",
    reps: "6–10",
  },
  {
    id: "bridge",
    name: "Glute bridge",
    muscle: "Legs",
    equipment: "Bodyweight",
    cue: "Lie on your back with feet planted. Raise your hips without arching your lower back.",
    reps: "10–12",
  },
  {
    id: "bird",
    name: "Bird dog",
    muscle: "Core",
    equipment: "Bodyweight",
    cue: "From hands and knees, slowly extend opposite arm and leg while keeping your torso steady.",
    reps: "6–8 / side",
  },
  {
    id: "pulldown",
    name: "Lat pulldown",
    muscle: "Back",
    equipment: "Full gym",
    cue: "Pull toward your upper chest with a steady torso, then return with control.",
    reps: "8–12",
  },
  {
    id: "legpress",
    name: "Leg press",
    muscle: "Legs",
    equipment: "Full gym",
    cue: "Set a comfortable seat position. Lower with control and avoid locking your knees.",
    reps: "8–12",
  },
];
export type SetLog = {
  id: string;
  reps: number;
  weight: number;
  done: boolean;
};
export type Session = {
  id: string;
  name: string;
  startedAt: string;
  finishedAt?: string;
  planId?: string;
  dayId?: string;
  planName?: string;
  unit: "kg" | "lb";
  entries: { exerciseId: string; targetReps?: string; sets: SetLog[] }[];
};
export type State = {
  profile: Profile | null;
  sessions: Session[];
  active: Session | null;
  plans?: WorkoutPlan[];
  activePlanId?: string | null;
  planProgress?: Record<string, number>;
  planDraft?: WorkoutPlan | null;
  /** Demo journals get a random starter lineup; the seed keeps it stable between renders. */
  demoSeed?: number;
};
export const emptyState: State = { profile: null, sessions: [], active: null };
export function program(p: Profile, index = 0) {
  const ids =
    p.equipment === "Bodyweight"
      ? ["squat", "pushup", "bridge", "bird"]
      : p.equipment === "Full gym"
        ? index % 2
          ? ["legpress", "press", "row", "bird"]
          : ["goblet", "floor", "pulldown", "bird"]
        : index % 2
          ? ["rdl", "press", "row", "bird"]
          : ["goblet", "floor", "row", "bird"];
  return ids.map((id) => exercises.find((e) => e.id === id)!);
}
function seededRandom(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
/** A varied full-body lineup: legs, push, pull and core that suit the equipment. */
export function shuffledProgram(
  p: Profile,
  seed: number,
  index = 0,
  prefer?: (id: string) => boolean,
) {
  const fits = (e: Exercise) =>
    p.equipment === "Full gym" ||
    e.equipment === p.equipment ||
    e.equipment === "Bodyweight";
  const slots: Muscle[][] = [["Legs"], ["Chest", "Shoulders"], ["Back"], ["Core"]];
  const random = seededRandom(seed + index * 7919);
  const fallback = program(p, index);
  const used = new Set<string>();
  return slots.map((muscles, i) => {
    let pool = exercises.filter(
      (e) => muscles.includes(e.muscle) && fits(e) && !used.has(e.id),
    );
    if (prefer) {
      const preferred = pool.filter((e) => prefer(e.id));
      if (preferred.length) pool = preferred;
    }
    const pick = pool.length
      ? pool[Math.floor(random() * pool.length)]
      : fallback[i];
    used.add(pick.id);
    return pick;
  });
}
export function startSession(p: Profile, index = 0): Session {
  return {
    id: crypto.randomUUID(),
    name: `Full body ${index % 2 ? "B" : "A"}`,
    startedAt: new Date().toISOString(),
    unit: p.unit,
    entries: program(p, index).map((e) => ({
      exerciseId: e.id,
      sets: Array.from(
        { length: startingSets(p.experience) },
        () => ({ id: crypto.randomUUID(), reps: 0, weight: 0, done: false }),
      ),
    })),
  };
}
export function completedSets(s: Session) {
  return s.entries.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0);
}
export function finishSession(s: Session): Session {
  if (!completedSets(s))
    throw new Error("Log at least one set before finishing.");
  return {
    ...s,
    finishedAt: new Date().toISOString(),
    entries: s.entries
      .map((e) => ({ ...e, sets: e.sets.filter((x) => x.done) }))
      .filter((e) => e.sets.length),
  };
}
export function validSet(s: SetLog) {
  return (
    Number.isSafeInteger(s.reps) &&
    s.reps > 0 &&
    Number.isFinite(s.weight) &&
    s.weight >= 0 &&
    s.weight <= 2000
  );
}
