/**
 * Session skeletons.
 *
 * Balance is authored here, not computed. A builder that picks movements to satisfy
 * per-muscle quotas will happily return three chest presses and call the week balanced,
 * because the arithmetic worked; the result is slop with a spreadsheet behind it. So each
 * day is an ordered list of slots — push against pull, knee against hip — and the
 * builder's only job is choosing which movement fills each one. A template that is
 * balanced stays balanced no matter what the library grows into.
 *
 * A slot says what it wants twice: `patterns` is the movement family, in order of
 * preference, and `prefer` is the muscle the slot exists to train. Both are needed,
 * because a pattern alone is not specific enough — a reverse fly and a cable row are both
 * horizontal pulls, and only one of them is a rear-delt movement. The builder resolves
 * ties with `prefer`, which is how the rear delts get trained at all.
 *
 * Slots are ordered heaviest first, because that is the order they should be trained in.
 * `from` holds a slot back until a level has the volume budget to justify it, which is how
 * single-joint work enters a plan: when there is room for it, not as a reward.
 */
import type { MovementPattern, MuscleId } from "../../domain/exercises";
import type { TrainingLevel } from "../../domain/progression";
import type { SlotRole } from "../../domain/volume";

export type TemplateSlot = {
  /** Stable within a day, so a rebuild keeps filling the same slot the same way. */
  id: string;
  label: string;
  /** Any one of these satisfies the slot; earlier is preferred. */
  patterns: MovementPattern[];
  /** The muscles this slot is for. Movements that train them win the slot. */
  prefer: MuscleId[];
  role: SlotRole;
  /** Omitted from plans below this level. */
  from?: TrainingLevel;
};

export type TemplateDay = { id: string; name: string; slots: TemplateSlot[] };

export type Template = {
  id: string;
  name: string;
  /** Training days a week this layout is written for. */
  days: number;
  /** Equipment answers this template can be built from. */
  equipment: ("Full gym" | "Dumbbells" | "Bodyweight")[];
  /** Below this level the layout itself is wrong, whatever the volume. */
  from?: TrainingLevel;
  schedule: string;
  cycle: TemplateDay[];
};

type SlotSpec = {
  patterns: MovementPattern[];
  prefer: MuscleId[];
  role: SlotRole;
  from?: TrainingLevel;
};

const slot = (id: string, label: string, spec: SlotSpec): TemplateSlot => ({ id, label, ...spec });

// The recurring slot intents, named once so two templates cannot disagree about what a
// "Shoulders" slot is for.
const chest: SlotSpec = { patterns: ["horizontalPush"], prefer: ["pecs"], role: "compound" };
const overhead: SlotSpec = { patterns: ["verticalPush"], prefer: ["frontDelts", "sideDelts"], role: "compound" };
const verticalBack: SlotSpec = { patterns: ["verticalPull"], prefer: ["lats"], role: "compound" };
/**
 * A vertical pull where one exists, a row where one does not. The dumbbell answer has
 * neither a pulldown nor a pull-up bar, so a strict vertical-pull slot leaves a full-body
 * day with no back movement at all — a template guarantee broken by an equipment gap.
 */
const anyBack: SlotSpec = { patterns: ["verticalPull", "horizontalPull"], prefer: ["lats"], role: "compound" };
const horizontalBack: SlotSpec = { patterns: ["horizontalPull"], prefer: ["midback", "lats"], role: "compound" };
const knee: SlotSpec = { patterns: ["squat"], prefer: ["quadriceps", "glutes"], role: "compound" };
const hip: SlotSpec = { patterns: ["hinge", "hipExtension"], prefer: ["hamstrings", "glutes"], role: "compound" };
const sideDelts: SlotSpec = { patterns: ["shoulderAbduction"], prefer: ["sideDelts"], role: "isolation" };
const rearDelts: SlotSpec = { patterns: ["horizontalPull"], prefer: ["rearDelts"], role: "isolation" };
const triceps: SlotSpec = { patterns: ["elbowExtension"], prefer: ["triceps"], role: "isolation" };
const biceps: SlotSpec = { patterns: ["elbowFlexion"], prefer: ["biceps"], role: "isolation" };
const calves: SlotSpec = { patterns: ["ankleExtension"], prefer: ["calves"], role: "isolation" };
const core: SlotSpec = { patterns: ["antiExtension", "antiRotation", "carry"], prefer: ["abs"], role: "isolation" };
const hamstrings: SlotSpec = { patterns: ["hinge", "hipExtension"], prefer: ["hamstrings"], role: "isolation" };
const quads: SlotSpec = { patterns: ["squat"], prefer: ["quadriceps"], role: "isolation" };
const at = (spec: SlotSpec, role: SlotRole, from?: TrainingLevel): SlotSpec => ({ ...spec, role, ...(from ? { from } : {}) });

/**
 * Full body, two or three days.
 *
 * Every session covers a knee-dominant leg movement, a hip hinge, a push and a pull. That
 * is the irreducible core: drop any one of the four and the week is lopsided no matter how
 * much volume the rest carries. Core work is ungated, because a novice's session has the
 * room for it and a trunk that cannot brace limits everything above it.
 *
 * Leg slots list a second pattern as a fallback. Every lunge in the library is rated
 * intermediate, so a novice's lunge slot would otherwise come back empty and leave a
 * full-body day with no legs in it — a template guarantee broken by a skill gate.
 */
const fullBodyDay = (
  id: string,
  name: string,
  legs: SlotSpec,
  push: SlotSpec,
  pull: SlotSpec,
  arm: SlotSpec,
): TemplateDay => ({
  id, name,
  slots: [
    slot(`${id}-legs`, "Legs", legs),
    slot(`${id}-push`, "Push", push),
    slot(`${id}-pull`, "Pull", pull),
    slot(`${id}-hinge`, "Hinge", at(hip, "secondary")),
    slot(`${id}-core`, "Core", core),
    slot(`${id}-arms`, "Arms", arm),
    slot(`${id}-delts`, "Shoulders", at(sideDelts, "isolation", "developing")),
    slot(`${id}-calves`, "Calves", at(calves, "isolation", "developing")),
  ],
});

const lunge: SlotSpec = { patterns: ["lunge", "squat"], prefer: ["quadriceps", "glutes"], role: "compound" };

const fullBodyCycle = [
  fullBodyDay("fba", "Full body A", knee, chest, anyBack, triceps),
  fullBodyDay("fbb", "Full body B", lunge, overhead, horizontalBack, biceps),
  fullBodyDay("fbc", "Full body C", knee, chest, horizontalBack, triceps),
];

export const fullBody2: Template = {
  id: "full-body-2", name: "Full body", days: 2, equipment: ["Full gym", "Dumbbells", "Bodyweight"],
  schedule: "Alternate A and B with at least a rest day between them.",
  cycle: fullBodyCycle.slice(0, 2),
};

export const fullBody3: Template = {
  id: "full-body-3", name: "Full body", days: 3, equipment: ["Full gym", "Dumbbells", "Bodyweight"],
  schedule: "Three non-consecutive days, with a rest day between each.",
  cycle: fullBodyCycle,
};

/**
 * Upper / lower, four days. Not for a novice: four days of split training is less useful
 * in a first month than the same work spread over three full-body sessions, where every
 * pattern is practised every session.
 *
 * Both a chest slot and a second chest slot, and the same for the back, because at one
 * movement each a twice-weekly upper day tops out near eight weekly sets — the bottom of
 * the evidence band. The second slot is what makes the intermediate and advanced targets
 * reachable at all.
 */
const upperDay = (id: string, name: string, first: SlotSpec, second: SlotSpec, arm: SlotSpec, arm2: SlotSpec): TemplateDay => ({
  id, name,
  slots: [
    slot(`${id}-a`, "Press", first),
    slot(`${id}-b`, "Pull", second),
    slot(`${id}-overhead`, "Overhead press", at(overhead, "secondary")),
    slot(`${id}-chest2`, "Second press", at({ patterns: ["horizontalPush", "horizontalAdduction"], prefer: ["pecs"], role: "secondary" }, "secondary", "developing")),
    slot(`${id}-back2`, "Second pull", at({ patterns: ["horizontalPull", "verticalPull"], prefer: ["midback"], role: "secondary" }, "secondary", "developing")),
    slot(`${id}-arms`, "Arms", arm),
    slot(`${id}-delts`, "Shoulders", at(sideDelts, "isolation", "developing")),
    slot(`${id}-rear`, "Rear delts", at(rearDelts, "isolation", "developing")),
    slot(`${id}-arms2`, "Arms", at(arm2, "isolation", "intermediate")),
  ],
});

const lowerDay = (id: string, name: string, first: SlotSpec, second: SlotSpec): TemplateDay => ({
  id, name,
  slots: [
    slot(`${id}-a`, "Legs", first),
    slot(`${id}-b`, "Hinge", second),
    slot(`${id}-single`, "Single leg", at(lunge, "secondary")),
    slot(`${id}-ham`, "Hamstrings", at(hamstrings, "isolation", "developing")),
    slot(`${id}-calves`, "Calves", at(calves, "isolation", "developing")),
    slot(`${id}-core`, "Core", core),
    slot(`${id}-quads`, "Quads", at(quads, "isolation", "intermediate")),
  ],
});

export const upperLower4: Template = {
  id: "upper-lower-4", name: "Upper / lower", days: 4, equipment: ["Full gym", "Dumbbells"], from: "developing",
  schedule: "Upper, Lower, rest, Upper, Lower, then two rest days.",
  cycle: [
    upperDay("ul4a", "Upper A", chest, verticalBack, triceps, biceps),
    lowerDay("ul4b", "Lower A", knee, hip),
    upperDay("ul4c", "Upper B", chest, horizontalBack, biceps, triceps),
    lowerDay("ul4d", "Lower B", hip, knee),
  ],
};

/** Upper / lower run five days, so one half is trained three times a fortnight. */
export const upperLower5: Template = {
  id: "upper-lower-5", name: "Upper / lower", days: 5, equipment: ["Full gym", "Dumbbells"], from: "intermediate",
  schedule: "Five sessions a week, rotating upper and lower across a ten-day cycle.",
  cycle: [
    upperDay("ul5a", "Upper A", chest, verticalBack, triceps, biceps),
    lowerDay("ul5b", "Lower A", knee, hip),
    upperDay("ul5c", "Upper B", chest, horizontalBack, biceps, triceps),
    lowerDay("ul5d", "Lower B", hip, knee),
    upperDay("ul5e", "Upper C", chest, horizontalBack, triceps, biceps),
  ],
};

/**
 * Push / pull / legs, six days. Only from intermediate: the layout assumes enough weekly
 * volume to be worth splitting this finely, and enough training history to recover from it.
 */
const pushDay = (id: string, name: string): TemplateDay => ({
  id, name,
  slots: [
    slot(`${id}-press`, "Press", chest),
    slot(`${id}-overhead`, "Overhead press", overhead),
    slot(`${id}-chest2`, "Second press", at({ patterns: ["horizontalPush", "horizontalAdduction"], prefer: ["pecs"], role: "secondary" }, "secondary")),
    slot(`${id}-delts`, "Shoulders", sideDelts),
    slot(`${id}-triceps`, "Triceps", triceps),
    slot(`${id}-triceps2`, "Triceps", at(triceps, "isolation", "advanced")),
  ],
});

const pullDay = (id: string, name: string): TemplateDay => ({
  id, name,
  slots: [
    slot(`${id}-vertical`, "Vertical pull", verticalBack),
    slot(`${id}-horizontal`, "Row", horizontalBack),
    slot(`${id}-back2`, "Second pull", at({ patterns: ["horizontalPull", "verticalPull"], prefer: ["midback"], role: "secondary" }, "secondary")),
    slot(`${id}-rear`, "Rear delts", rearDelts),
    slot(`${id}-biceps`, "Biceps", biceps),
    slot(`${id}-biceps2`, "Biceps", at(biceps, "isolation", "advanced")),
  ],
});

export const pushPullLegs6: Template = {
  id: "ppl-6", name: "Push / pull / legs", days: 6, equipment: ["Full gym"], from: "intermediate",
  schedule: "Push, Pull, Legs, repeated twice, with one rest day.",
  cycle: [
    pushDay("ppla", "Push A"), pullDay("pplb", "Pull A"), lowerDay("pplc", "Legs A", knee, hip),
    pushDay("ppld", "Push B"), pullDay("pple", "Pull B"), lowerDay("pplf", "Legs B", hip, knee),
  ],
};

export const templates: Template[] = [fullBody2, fullBody3, upperLower4, upperLower5, pushPullLegs6];

const order: TrainingLevel[] = ["novice", "developing", "intermediate", "advanced"];
export const levelAllows = (from: TrainingLevel | undefined, level: TrainingLevel) =>
  !from || order.indexOf(level) >= order.indexOf(from);

export const templatesFor = (days: number, equipment: Template["equipment"][number], level: TrainingLevel) =>
  templates.filter(t => t.days === days && t.equipment.includes(equipment) && levelAllows(t.from, level));
