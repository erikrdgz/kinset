import { describe, expect, test } from "vitest";
import { assumedEquipment, canPerform, findExercise, type MuscleId } from "../../domain/exercises";
import type { Profile } from "../../domain/legacy";
import { trainingLevel, trainingLevels, type TrainingLevel } from "../../domain/progression";
import {
  achievableTargets,
  majorMuscles,
  plannedWeeklySets,
  sessionBudget,
  setsForRole,
  setsPerDay,
  targetFor,
} from "../../domain/volume";
import { blockWeeks, completedBlocks } from "../../domain/blocks";
import { emptyJournal, type Journal } from "../../domain/schema";
import { simulate, simulatedNow } from "../../domain/simulate";
import { planSchema } from "../../plans";
import { advanceBlock, buildPlan } from "./planBuilder";
import { legacyStarterPlan } from "./recommendation";

const base: Profile = {
  name: "Test", goal: "Build muscle", days: 3, equipment: "Full gym",
  experience: "New to lifting", unit: "lb", weight: 185, height: "",
};

const equipments = ["Full gym", "Dumbbells", "Bodyweight"] as const;
const every = (fn: (profile: Profile, level: TrainingLevel) => void) => {
  for (const equipment of equipments)
    for (const days of [1, 2, 3, 4, 5, 6, 7])
      for (const level of trainingLevels) fn({ ...base, equipment, days }, level);
};

const patternsOf = (plan: ReturnType<typeof buildPlan>["plan"]) =>
  plan.days.map(day => day.entries.flatMap(entry => findExercise(entry.exerciseId)!.patterns));

describe("the plan a profile gets", () => {
  test("is the same plan every time, for every answer", () => {
    every((profile, level) => {
      expect(buildPlan(profile, level).plan).toEqual(buildPlan(profile, level).plan);
    });
  });

  test("validates, and only ever prescribes movements the lifter can actually perform", () => {
    every((profile, level) => {
      const { plan } = buildPlan(profile, level);
      expect(planSchema.safeParse(plan).success).toBe(true);
      const available = assumedEquipment(profile.equipment);
      for (const day of plan.days) {
        for (const entry of day.entries) {
          const exercise = findExercise(entry.exerciseId)!;
          expect(exercise.role).toBe("strength");
          expect(exercise.review.state).toBe("published");
          // A plan entry prescribes reps, so a timed hold has no honest place in one.
          expect(exercise.measurement.kind).toBe("reps");
          expect(canPerform(exercise, available)).toBe(true);
        }
        expect(new Set(day.entries.map(e => e.exerciseId)).size).toBe(day.entries.length);
      }
    });
  });

  test("keeps every session inside its level's budget", () => {
    every((profile, level) => {
      for (const sets of setsPerDay(buildPlan(profile, level).plan))
        expect(sets).toBeLessThanOrEqual(sessionBudget[level]);
    });
  });
});

describe("balance is a property of the template, not of the arithmetic", () => {
  test("every full-body session trains knee, hip, push and pull", () => {
    for (const equipment of equipments) {
      const { plan, unfilled } = buildPlan({ ...base, equipment, days: 3 }, "developing");
      for (const patterns of patternsOf(plan)) {
        const flat = patterns.flat();
        expect(flat.some(p => p === "squat" || p === "lunge")).toBe(true);
        expect(flat.some(p => p === "hinge" || p === "hipExtension")).toBe(true);
        expect(flat.some(p => p === "horizontalPush" || p === "verticalPush")).toBe(true);
        // Bodyweight has no loaded pull and no pull-up bar, so the one gap the library
        // genuinely has must be REPORTED rather than silently filled with a leg movement.
        const pulled = flat.some(p => p === "horizontalPull" || p === "verticalPull");
        expect(pulled || unfilled.some(u => u.label === "Pull")).toBe(true);
      }
    }
  });

  test("an upper day presses and pulls, and a lower day covers both hip and knee", () => {
    const { plan } = buildPlan({ ...base, days: 4 }, "intermediate");
    for (const day of plan.days) {
      const flat = day.entries.flatMap(e => findExercise(e.exerciseId)!.patterns);
      if (day.name.startsWith("Upper")) {
        expect(flat.some(p => p === "horizontalPush" || p === "verticalPush")).toBe(true);
        expect(flat.some(p => p === "horizontalPull" || p === "verticalPull")).toBe(true);
      } else {
        expect(flat).toContain("squat");
        expect(flat.some(p => p === "hinge" || p === "hipExtension")).toBe(true);
      }
    }
  });

  test("no major muscle is left on the four weekly sets the old generators gave", () => {
    for (const level of trainingLevels) {
      const days = level === "novice" ? 3 : 4;
      const built = buildPlan({ ...base, days }, level);
      for (const muscle of majorMuscles) expect(built.weeklySets.get(muscle) ?? 0).toBeGreaterThanOrEqual(6);
    }
  });

  /**
   * The regression that justified the set-shaving rule in `withinBudget`. Dropping whole
   * movements from the tail to fit the budget took out every arm, side-delt and rear-delt
   * slot on an upper day, so the plan came back with the compounds intact and nothing
   * else — balanced by day, useless by muscle.
   */
  test("direct arm and delt work survives the session budget", () => {
    for (const level of ["intermediate", "advanced"] as const) {
      const built = buildPlan({ ...base, days: 4 }, level);
      for (const muscle of ["biceps", "triceps", "sideDelts", "rearDelts"] as MuscleId[])
        expect(built.weeklySets.get(muscle) ?? 0).toBeGreaterThan(0);
    }
  });
});

describe("the level the lifter claims is honoured immediately", () => {
  test("volume rises with every rung and never falls", () => {
    for (const equipment of equipments) {
      let previous = 0;
      for (const level of trainingLevels) {
        const built = buildPlan({ ...base, equipment, days: 4 }, level);
        const total = setsPerDay(built.plan).reduce((a, b) => a + b, 0) / built.plan.days.length;
        expect(total).toBeGreaterThanOrEqual(previous);
        previous = total;
      }
      expect(previous).toBeGreaterThan(setsForRole.novice.compound * 4);
    }
  });

  /**
   * Erik's test, in code: no beginner is handed volume skull crushers, and an experienced
   * lifter who says so on day one is not handed the beginner's version of a movement they
   * already own.
   */
  test("skill-rated movements are gated by level, in both directions", () => {
    const ids = (level: TrainingLevel) =>
      buildPlan({ ...base, days: 4 }, level).plan.days.flatMap(d => d.entries.map(e => e.exerciseId));
    const hardest = (level: TrainingLevel) =>
      new Set(ids(level).map(id => findExercise(id)!.difficulty));

    expect(hardest("novice")).toEqual(new Set(["beginner"]));
    expect(hardest("developing").has("advanced")).toBe(false);
    // Skull crushers are rated intermediate: off limits for a novice, available to a
    // lifter who reports experience, with no sessions logged at all.
    expect(ids("novice")).not.toContain("lyingdbextension");
    expect(ids("intermediate")).toContain("lyingdbextension");
    // And the advanced bodyweight movements open up rather than staying decorative.
    expect(ids("advanced").some(id => findExercise(id)!.difficulty === "advanced")).toBe(true);
  });

  test("a richer split is offered only once the level can use it", () => {
    expect(buildPlan({ ...base, days: 4 }, "novice").template.id).toBe("full-body-3");
    expect(buildPlan({ ...base, days: 4 }, "developing").template.id).toBe("upper-lower-4");
    expect(buildPlan({ ...base, days: 6 }, "developing").template.id).toBe("upper-lower-4");
    expect(buildPlan({ ...base, days: 6 }, "advanced").template.id).toBe("ppl-6");
  });
});

describe("what the plan cannot deliver, it says", () => {
  test("a missing slot names the equipment that would open it", () => {
    const { unfilled } = buildPlan({ ...base, equipment: "Bodyweight", days: 3 }, "novice");
    const pull = unfilled.find(u => u.label === "Pull");
    expect(pull).toBeTruthy();
    expect(pull!.missingEquipment.length).toBeGreaterThan(0);
    // Nothing is invented to fill it, and the day it belongs to is named.
    expect(pull!.dayId).toBeTruthy();
  });

  test("shortfalls are measured against what the week can hold", () => {
    const built = buildPlan({ ...base, days: 2 }, "advanced");
    expect(built.achievable.constrained).toBe(true);
    for (const row of built.shortfalls)
      expect(row.target).toBeLessThan(targetFor("advanced", row.muscle));
  });

  test("a one-day week gets the smallest layout rather than nothing", () => {
    const built = buildPlan({ ...base, days: 1 }, "novice");
    expect(built.daysPerWeek).toBe(1);
    expect(built.plan.days.length).toBeGreaterThan(0);
  });
});

describe("finishing a program hands over the next one", () => {
  const profile = { ...base, days: 4 };
  const movements = (plan: { days: { entries: { exerciseId: string }[] }[] }) =>
    plan.days.flatMap(d => d.entries.map(e => e.exerciseId)).join();

  /** A journal that has trained one built plan for `weeks`, as the app would record it. */
  const trained = (level: TrainingLevel, weeks: number, variant = 0) => {
    const plan = buildPlan(profile, level, variant).plan;
    const { journal } = simulate({ profile, plan, weeks, attendance: 1 });
    return { ...journal, plans: [plan], activePlanId: plan.id };
  };

  test("nothing happens part-way through a block", () => {
    const midBlock = trained("novice", 3);
    expect(advanceBlock(midBlock)).toBe(midBlock);
    const untrained = { ...emptyJournal, profile, plans: [buildPlan(profile, "novice").plan] };
    expect(advanceBlock(untrained)).toBe(untrained);
    const noPlan = { ...emptyJournal, profile };
    expect(advanceBlock(noPlan)).toBe(noPlan);
  });

  test("a finished block is replaced by a different program", () => {
    const done = trained("novice", blockWeeks.novice + 1);
    expect(completedBlocks(done)).toHaveLength(1);

    const after = advanceBlock(done);
    expect(after.plans).toHaveLength(2);
    expect(after.plans![0]).toEqual(done.plans![0]);
    expect(after.activePlanId).not.toBe(done.activePlanId);

    // Not the same program again. Finishing this one also cleared the first gate, so the
    // layout changes too — the rotation on its own is checked below.
    const next = after.plans!.find(p => p.id === after.activePlanId)!;
    expect(movements(next)).not.toBe(movements(done.plans![0]));

    // The handover happens once: the new block has no sessions, so there is nothing to finish.
    expect(advanceBlock(after)).toBe(after);
  });

  test("the next rotation varies the movements without touching the layout", () => {
    // Variation at the same level: the template is the balance guarantee, so it holds
    // still while the movements filling it rotate.
    const first = buildPlan(profile, "intermediate", 0).plan;
    const second = buildPlan(profile, "intermediate", 1).plan;
    expect(movements(second)).not.toBe(movements(first));
    expect(second.days.map(d => d.name)).toEqual(first.days.map(d => d.name));
    expect(second.days.map(d => d.entries.length)).toEqual(first.days.map(d => d.entries.length));
  });

  test("a stalled block ends early rather than running its full length", () => {
    const stalled = trained("novice", blockWeeks.novice);
    const plateaued = (() => {
      const plan = buildPlan(profile, "novice").plan;
      const { journal } = simulate({ profile, plan, weeks: blockWeeks.novice, attendance: 1, plateauAfter: 1 });
      return { ...journal, plans: [plan], activePlanId: plan.id };
    })();
    const [steady] = completedBlocks(stalled);
    const [stuck] = completedBlocks(plateaued);
    expect(steady.endedBy).toBe("weeks");
    expect(stuck.endedBy).toBe("stall");
    expect(stuck.trainingWeeks).toBeLessThan(steady.trainingWeeks);
  });

  test("a plan the user owns is never replaced", () => {
    const done = trained("novice", blockWeeks.novice + 1);
    const own = legacyStarterPlan(profile).plan;
    const handBuilt = { ...done, plans: [own], activePlanId: own.id,
      sessions: done.sessions.map(s => ({ ...s, planId: own.id })) };
    expect(advanceBlock(handBuilt)).toBe(handBuilt);

    const edited = { ...done.plans![0], origin: { ...done.plans![0].origin!, edited: true } };
    const theirs = { ...done, plans: [edited] };
    expect(advanceBlock(theirs)).toBe(theirs);
  });

  /**
   * The app's own finish path, replayed one session at a time. Advancement is blocks
   * completed, so what this proves is the loop: train a program, finish it, get the next.
   */
  // Several programs' worth of sessions end to end; slower than the default budget
  // allows on CI hardware, so it carries its own.
  test("training through several blocks keeps handing over new programs", () => {
    const weeks = 60;
    const { journal } = simulate({
      profile, plan: buildPlan(profile, "novice").plan, weeks, attendance: 0.9,
      replan: level => buildPlan(profile, level).plan,
    });
    const ordered = [...journal.sessions].sort((a, b) => Date.parse(a.finishedAt!) - Date.parse(b.finishedAt!));

    const first = buildPlan(profile, "novice").plan;
    let live: Journal = { ...emptyJournal, profile, plans: [first], activePlanId: first.id };
    for (const session of ordered) {
      // The simulation trained its own rotation; the app only ever logs the active plan.
      const logged = { ...session, planId: live.activePlanId!, dayId: undefined };
      live = advanceBlock({ ...live, sessions: [logged, ...live.sessions] }, Date.parse(session.finishedAt!));
    }
    expect(completedBlocks(live).length).toBeGreaterThanOrEqual(3);
    // One plan per block handed over, not one per session.
    expect(live.plans!.length).toBe(completedBlocks(live).length + 1);
    expect(trainingLevel(live, simulatedNow({ weeks }))).not.toBe("novice");
  }, 30_000);
});

describe("the volume model's own arithmetic", () => {
  test("weekly sets scale with how fast the cycle turns over", () => {
    const { plan } = buildPlan({ ...base, days: 3 }, "developing");
    const weekly = plannedWeeklySets(plan, 3);
    const halfSpeed = plannedWeeklySets(plan, 1.5);
    for (const [muscle, sets] of weekly)
      expect(halfSpeed.get(muscle)).toBeCloseTo(sets / 2, 5);
  });

  test("a set counts for each primary muscle and for no supporting one", () => {
    const plan = planSchema.parse({
      id: "t", name: "t",
      days: [{ id: "d", name: "d", entries: [{ exerciseId: "dbbench", sets: 3, repsMin: 8, repsMax: 12 }] }],
    });
    const weekly = plannedWeeklySets(plan, 1);
    expect(weekly.get("pecs")).toBe(3);
    // Triceps and front delts are supporting on a bench press. Real work, uncredited.
    expect(weekly.get("triceps")).toBeUndefined();
    expect(weekly.get("frontDelts")).toBeUndefined();
  });

  test("targets are scaled down, never up, when the days cannot hold them", () => {
    for (const level of trainingLevels) {
      expect(achievableTargets(level, 6).scale).toBe(1);
      expect(achievableTargets(level, 1).scale).toBeLessThan(1);
      expect(achievableTargets(level, 1).major).toBeLessThan(achievableTargets(level, 6).major);
    }
  });
});
