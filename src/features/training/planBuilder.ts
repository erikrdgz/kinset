/**
 * Filling a template's slots from the library.
 *
 * The template decides what the session contains; this decides which movement fills each
 * slot and how many sets it is worth. The split of responsibility matters: balance is a
 * property of the skeleton, so no choice made here can unbalance a day. The worst this
 * can do is leave a slot empty — and an empty slot is reported, never papered over with
 * whatever movement happened to share a browse group.
 *
 * Level enters in three places and nowhere else: which templates are offered, which slots
 * are included, and how many sets each slot is worth. A self-reported advanced lifter
 * therefore gets an advanced plan on day one, which is the point.
 */
import {
  assumedEquipment,
  canPerform,
  exerciseDefinitions,
  type Difficulty,
  type EquipmentItem,
  type ExerciseDefinition,
  type MuscleId,
} from "../../domain/exercises";
import { blockOf, completedBlocks } from "../../domain/blocks";
import type { Profile } from "../../domain/legacy";
import { trainingLevel, trainingLevels, type TrainingLevel } from "../../domain/progression";
import type { Journal } from "../../domain/schema";
import {
  achievableTargets,
  plannedWeeklySets,
  sessionBudget,
  setsForRole,
  targetFor,
  type SlotRole,
} from "../../domain/volume";
import { planSchema, type PlanDay, type PlanEntry, type WorkoutPlan } from "../../plans";
import { TRAINING_SOURCE } from "./programCatalog";
import { levelAllows, templates, type Template, type TemplateSlot } from "./templates";

/** A slot no available movement could fill. */
export type UnfilledSlot = {
  dayId: string;
  slotId: string;
  label: string;
  /** The fewest extra pieces that would open the slot. Empty when nothing would. */
  missingEquipment: EquipmentItem[];
};

export type BuiltPlan = {
  plan: WorkoutPlan;
  template: Template;
  level: TrainingLevel;
  daysPerWeek: number;
  /** What this many days can hold, and whether that falls short of the level's aim. */
  achievable: ReturnType<typeof achievableTargets>;
  unfilled: UnfilledSlot[];
  /** Direct weekly sets the plan prescribes, per primary muscle. */
  weeklySets: Map<MuscleId, number>;
  /** Muscles the plan does not reach the achievable target for, worst first. */
  shortfalls: { muscle: MuscleId; target: number; planned: number }[];
};

const difficultyOrder: Difficulty[] = ["beginner", "intermediate", "advanced"];

/**
 * The hardest movement a level is trusted with.
 *
 * `difficulty` in the catalogue is a SKILL axis, not a volume one — the chin-up and the
 * ab wheel are advanced because they are hard to do, not because they are a lot of work.
 * So it gates on the lifter's level rather than on the set budget: a novice is not handed
 * a movement they cannot yet perform, and an experienced lifter is not handed a
 * beginner's version of one they already own.
 */
const skillCeiling: Record<TrainingLevel, Difficulty> = {
  novice: "beginner",
  developing: "intermediate",
  intermediate: "advanced",
  advanced: "advanced",
};

const strengthPool = exerciseDefinitions.filter(
  e =>
    e.review.state === "published" &&
    e.role === "strength" &&
    // A plan entry prescribes reps, so a plank would be saved as "20 reps" of a hold.
    e.measurement.kind === "reps",
);

const matches = (exercise: ExerciseDefinition, slot: TemplateSlot) =>
  exercise.patterns.some(p => slot.patterns.includes(p));

/**
 * Where the slot's own pattern order puts this movement. The first pattern listed is the
 * one the slot is really asking for; the rest are acceptable substitutes.
 */
const patternRank = (exercise: ExerciseDefinition, slot: TemplateSlot) =>
  Math.min(...slot.patterns.map(p => (exercise.patterns.includes(p) ? slot.patterns.indexOf(p) : 99)));

/** How many of the muscles the slot is for this movement actually trains directly. */
const hits = (exercise: ExerciseDefinition, slot: TemplateSlot) =>
  exercise.primaryMuscles.filter(muscle => slot.prefer.includes(muscle)).length;

/** Primary muscles the slot did not ask for. Fewer is a more precise fill. */
const spill = (exercise: ExerciseDefinition, slot: TemplateSlot) =>
  exercise.primaryMuscles.filter(muscle => !slot.prefer.includes(muscle)).length;

/**
 * Whether the movement has somewhere to go.
 *
 * Double progression needs a load to add, so an unloadable movement is a dead end: the log
 * can record more reps but the plan cannot ask for more weight. This demotes the push-up
 * and the bodyweight good morning below a press and a Romanian deadlift. The pull-up and
 * the chin-up are unaffected, because the catalogue measures them as `addedBodyweight` —
 * they take load, which is exactly why they stay a serious lifter's vertical pull.
 */
const progressionRank = (exercise: ExerciseDefinition) =>
  exercise.measurement.load === "none" ? 1 : 0;

/** The fewest extra pieces that would let some movement fill the slot. */
function missingFor(slot: TemplateSlot, available: ReadonlySet<EquipmentItem>, level: TrainingLevel) {
  const ceiling = difficultyOrder.indexOf(skillCeiling[level]);
  const routes = strengthPool
    .filter(e => matches(e, slot) && difficultyOrder.indexOf(e.difficulty) <= ceiling)
    .map(e => e.requires.filter(item => !available.has(item)));
  if (!routes.length) return [];
  return routes.sort((a, b) => a.length - b.length)[0];
}

/**
 * How a movement ranks for a slot, as keys compared in order.
 *
 * Ordered, not scored: a weighted sum lets a strong showing on one axis buy a bad pick on
 * another, and "the main press is a cable fly, but it scored well on variety" is exactly
 * the kind of result that makes a generated plan feel generated.
 *
 * Two of the keys depend on what the slot is for. A compound slot needs a multi-joint
 * movement, and the number of muscles a movement *supports* is the catalogue's only
 * signature of that — without it the straight-arm pulldown, a single-joint lat movement
 * with the same pattern and the same primary muscle as a lat pulldown, wins the main
 * vertical pull. And variety outranks precision on compound slots but not on isolation
 * ones: Upper B should press something other than Upper A's press, while a quad slot
 * should take the leg extension both times rather than reaching for a sumo squat.
 */
function rankKeys(
  exercise: ExerciseDefinition,
  slot: TemplateSlot,
  usedInCycle: ReadonlySet<string>,
) {
  const fresh = Number(usedInCycle.has(exercise.id));
  const precise = spill(exercise, slot);
  const isolation = slot.role === "isolation";
  return [
    patternRank(exercise, slot),
    -hits(exercise, slot),
    progressionRank(exercise),
    ...(isolation ? [precise, fresh] : [fresh, precise]),
    isolation ? 0 : -exercise.supportingMuscles.length,
    // Among equals, the most demanding version the lifter is trusted with.
    -difficultyOrder.indexOf(exercise.difficulty),
  ];
}

/**
 * How many of the best candidates a slot will rotate through across blocks.
 *
 * Three, not the whole pool: the research line is that PLANNED variation beats changing
 * things at random, and a slot that cycles its entire pool is just randomness with a
 * counter. Rotating the top few keeps every block a defensible choice for the slot and
 * still means your second program is not your first one again.
 */
const ROTATION = 3;

/** Pick the movement for one slot. */
function choose(
  slot: TemplateSlot,
  available: ReadonlySet<EquipmentItem>,
  level: TrainingLevel,
  usedToday: ReadonlySet<string>,
  usedInCycle: ReadonlySet<string>,
  variant: number,
) {
  const ceiling = difficultyOrder.indexOf(skillCeiling[level]);
  const pool = strengthPool.filter(
    e =>
      matches(e, slot) &&
      canPerform(e, available) &&
      difficultyOrder.indexOf(e.difficulty) <= ceiling &&
      // The schema forbids a repeat within a day, and a day that repeats a movement was
      // not training the slot it claimed to.
      !usedToday.has(e.id),
  );
  if (!pool.length) return null;
  const ranked = pool.sort((a, b) => {
    const left = rankKeys(a, slot, usedInCycle);
    const right = rankKeys(b, slot, usedInCycle);
    for (let i = 0; i < left.length; i += 1) if (left[i] !== right[i]) return left[i] - right[i];
    return a.id.localeCompare(b.id);
  });
  return ranked[variant % Math.min(ranked.length, ROTATION)];
}

/**
 * Reps for a slot. The catalogue's own default range is the baseline; a strength goal
 * pulls the heavy slots down into a lower range, but only where load can actually be
 * added — telling someone to do five push-ups is not strength work.
 */
function repsFor(exercise: ExerciseDefinition, role: SlotRole, goal: Profile["goal"]) {
  const heavy = goal === "Build strength" && role === "compound" && exercise.measurement.load !== "none";
  if (!heavy) return { repsMin: exercise.defaultReps.min, repsMax: exercise.defaultReps.max };
  return { repsMin: Math.min(5, exercise.defaultReps.min), repsMax: Math.min(8, exercise.defaultReps.max) };
}

/** Below this a slot is not a prescription, so shaving stops here and dropping begins. */
const SET_FLOOR = 2;

/**
 * Trim a day down to the session budget.
 *
 * Sets go before slots. The first version of this dropped whole movements from the tail,
 * which sounds reasonable until you notice the tail of every upper day is the side delts,
 * rear delts and arms — so an intermediate's plan came back with no direct arm work at
 * all, while the compounds it protected pushed the glutes to 22 weekly sets. The template
 * is the balance guarantee, so its slots are close to inviolable: shave accessories one
 * set at a time down to a floor of two, and drop a slot only when shaving cannot get
 * there. Compound slots are never shaved and never dropped.
 */
function withinBudget(entries: (PlanEntry & { role: SlotRole })[], budget: number) {
  const kept = [...entries];
  const total = () => kept.reduce((sum, entry) => sum + entry.sets, 0);
  for (const role of ["isolation", "secondary"] as const)
    for (let i = kept.length - 1; i >= 0 && total() > budget; i -= 1) {
      if (kept[i].role !== role) continue;
      while (kept[i].sets > SET_FLOOR && total() > budget)
        kept[i] = { ...kept[i], sets: kept[i].sets - 1 };
    }
  for (const role of ["isolation", "secondary"] as const)
    while (total() > budget) {
      const last = kept.map(e => e.role).lastIndexOf(role);
      if (last < 0) break;
      kept.splice(last, 1);
    }
  return kept;
}

/** The layout to use: the richest one this level, equipment and schedule can support. */
export function chooseTemplate(days: number, equipment: Profile["equipment"], level: TrainingLevel) {
  const eligible = templates.filter(t => t.equipment.includes(equipment) && levelAllows(t.from, level));
  // At or below the days committed to, take the richest. Below every layout — a one-day
  // week — take the smallest and let its cycle rotate more slowly.
  const fitting = eligible.filter(t => t.days <= days);
  return (fitting.length ? fitting : eligible).sort((a, b) =>
    fitting.length ? b.days - a.days : a.days - b.days,
  )[0];
}

/**
 * Build a plan for a profile at a level.
 *
 * Deterministic: the same profile and level always produce the same plan, so the setup
 * preview and the saved plan cannot disagree, and a rebuild is not a reshuffle.
 */
export function buildPlan(profile: Profile, level: TrainingLevel, variant = 0): BuiltPlan {
  const template = chooseTemplate(profile.days, profile.equipment, level);
  const available = assumedEquipment(profile.equipment);
  const budget = sessionBudget[level];
  const unfilled: UnfilledSlot[] = [];
  const usedInCycle = new Set<string>();

  const days: PlanDay[] = template.cycle.map(day => {
    const usedToday = new Set<string>();
    const picked: (PlanEntry & { role: SlotRole })[] = [];

    for (const slot of day.slots) {
      if (!levelAllows(slot.from, level)) continue;
      const exercise = choose(slot, available, level, usedToday, usedInCycle, variant);
      if (!exercise) {
        unfilled.push({
          dayId: day.id,
          slotId: slot.id,
          label: slot.label,
          missingEquipment: missingFor(slot, available, level),
        });
        continue;
      }
      usedToday.add(exercise.id);
      usedInCycle.add(exercise.id);
      picked.push({
        exerciseId: exercise.id,
        sets: setsForRole[level][slot.role],
        role: slot.role,
        ...repsFor(exercise, slot.role, profile.goal),
      });
    }

    return {
      id: `${template.id}-${day.id}`,
      name: day.name,
      entries: withinBudget(picked, budget).map(({ role: _role, ...entry }) => entry),
    };
  });

  const daysPerWeek = Math.min(profile.days, template.days);
  const plan: WorkoutPlan = {
    // Every input that changes the prescription is in the id, so two different plans can
    // never collide and the same answers always resolve to the same saved plan.
    id: `kinset-${template.id}-${level}-${profile.goal}-${daysPerWeek}-b${variant}`,
    name: template.name,
    days: days.filter(day => day.entries.length > 0),
    origin: {
      programId: `kinset-${template.id}`,
      revision: 1,
      kind: "kinset",
      author: "Kinset",
      sources: [{ title: "Resistance training guidance", author: "ACSM", url: TRAINING_SOURCE }],
      daysPerWeek,
      level,
      schedule: template.schedule,
      progression:
        "Keep a weight until every working set reaches the top of its rep range with controlled form. Then use the smallest available increase and work up from the lower end again.",
      effort:
        level === "novice"
          ? "Finish with about 3 reps still possible while you learn each lift."
          : "Finish most sets with about 1–2 reps still possible.",
      changes: [
        `Kinset-authored ${template.name.toLowerCase()} layout, informed by ACSM guidance. Exercise selection and rep targets are Kinset's.`,
        `Set counts follow the ${level} level: ${setsForRole[level].compound} sets on compound movements, ${setsForRole[level].secondary} on secondary, ${setsForRole[level].isolation} on isolation, within ${budget} working sets a session.`,
      ],
    },
  };

  const weeklySets = plannedWeeklySets(plan, daysPerWeek);
  // Shortfalls are measured against what the week can hold, not against the level's aim:
  // reporting a gap a four-day schedule could never close blames the plan for the schedule.
  const achievable = achievableTargets(level, daysPerWeek);
  const shortfalls = muscleTargets(level)
    .map(muscle => ({
      muscle,
      target: Math.round(targetFor(level, muscle) * achievable.scale),
      planned: weeklySets.get(muscle) ?? 0,
    }))
    .filter(row => row.planned < row.target)
    .sort((a, b) => b.target - b.planned - (a.target - a.planned));

  return { plan: planSchema.parse(plan), template, level, daysPerWeek, achievable, unfilled, weeklySets, shortfalls };
}

const muscleTargets = (level: TrainingLevel): MuscleId[] =>
  (["pecs", "lats", "midback", "quadriceps", "hamstrings", "glutes", "frontDelts", "sideDelts", "rearDelts", "biceps", "triceps", "calves", "abs"] as MuscleId[])
    .filter(muscle => targetFor(level, muscle) > 0);

/** The plan for a journal's own profile, at the level its log has earned. */
export function buildPlanFor(journal: Journal, now = Date.now()) {
  if (!journal.profile) return null;
  return buildPlan(journal.profile, trainingLevel(journal, now), completedBlocks(journal).length);
}

/**
 * `plans.ts` lists the training levels itself, because importing them would close a cycle
 * through the journal schema. These two assignments fail to compile if the lists drift.
 */
type PlanLevel = NonNullable<NonNullable<WorkoutPlan["origin"]>["level"]>;
const _levelsMatchForward: PlanLevel[] = [...trainingLevels];
const _levelsMatchBack: TrainingLevel[] = [..._levelsMatchForward];
void _levelsMatchBack;

/**
 * A plan the rebuild owns: one a generator built for a level, which its owner has not
 * since edited. Everything else — the two hand-authored routines, a plan the user wrote,
 * a generated plan they have since changed — is theirs, and is left alone.
 */
const rebuildable = (plan: WorkoutPlan) => Boolean(plan.origin?.level) && !plan.origin?.edited;

/**
 * Hand over the next program when the current one is finished.
 *
 * This is the loop the whole engine exists to serve: you train a block, you finish it,
 * you get the next one. It fires on the block completing rather than on a rung being
 * earned, because those are not the same event — a block can finish without clearing a
 * gate, and somebody who has just completed a program should not be handed the same
 * program back while they wait for one.
 *
 * The next block is built at whatever level the log now supports and at the next
 * rotation, so it differs even when the level has not moved. The old plan stays in the
 * journal: finished sessions reference it by id, and a history that loses the plan it
 * was trained on is a history with a hole in it. The new one starts at its own first
 * day, since a cycle position means nothing carried across layouts of different lengths.
 *
 * Returns the journal unchanged when there is nothing to do, so callers can apply it
 * unconditionally.
 */
export function advanceBlock(journal: Journal, now = Date.now()): Journal {
  const plans = journal.plans ?? [];
  const active = plans.find(plan => plan.id === journal.activePlanId);
  if (!journal.profile || !active || !rebuildable(active)) return journal;

  if (!blockOf(journal, active.id)?.complete) return journal;

  const { plan } = buildPlan(journal.profile, trainingLevel(journal, now), completedBlocks(journal).length);
  // Deterministic ids mean a rebuild can land on a plan already in the journal. Switching
  // to it is right; appending a duplicate is not.
  if (plans.some(existing => existing.id === plan.id))
    return plan.id === active.id ? journal : { ...journal, activePlanId: plan.id };
  return { ...journal, plans: [...plans, plan], activePlanId: plan.id };
}
