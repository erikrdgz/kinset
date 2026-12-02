import { describe, expect, it } from "vitest";
import { recommendPlan, planVariants, legacyStarterPlan, useRecommendedPlan, coverageNote } from "./recommendation";
import { matchPublishedPrograms } from "./programCatalog";
import { planSchema } from "../../plans";
import { emptyJournal, findExercise, assumedEquipment, applyCommand, parseJournal, type Profile } from "../../domain";
import { nextWorkout, buildSession, advancePlan } from "./workout";
import { weekContext, resumeIndex } from "../today/model";

const profile: Profile = { name: "Test", goal: "Body recomposition", days: 4, equipment: "Full gym", experience: "Getting back into it", unit: "kg", weight: "", height: "" };

/** The adapted published routine, which the slot-built plan now precedes in the list. */
const adapted = (p: Profile) => recommendPlan(p, 1).plan;
/** The Kinset foundation, last wherever the adapted routine does not apply. */
const foundation = (p: Profile) => recommendPlan(p, planVariants(p).length - 1).plan;

describe("source-backed recommendation matrix", () => {
  it("validates all 420 supported combinations, persists provenance and respects equipment", () => {
    for (const equipment of ["Full gym", "Dumbbells", "Bodyweight"] as const) {
      for (const days of [1, 2, 3, 4, 5, 6, 7]) {
        for (const experience of ["New to lifting", "Getting back into it", "Training regularly", "Training for years"] as const) {
          for (const goal of ["Build muscle", "Body recomposition", "Build strength", "Build consistency", "Support getting leaner"] as const) {
            const p = { ...profile, equipment, days, experience, goal };
            const { plan } = recommendPlan(p);
            expect(planSchema.safeParse(plan).success).toBe(true);
            expect(recommendPlan(p).plan).toEqual(plan);
            expect(plan.origin!.daysPerWeek).toBeLessThanOrEqual(days);
            expect(plan.origin!.sources.every(s => s.url.startsWith("https://"))).toBe(true);
            for (const day of plan.days) for (const entry of day.entries) {
              const exercise = findExercise(entry.exerciseId)!;
              expect(exercise.measurement.kind).toBe("reps");
              expect(exercise.requires.every(item => assumedEquipment(equipment).has(item))).toBe(true);
            }
            const parsed = parseJournal({ ...emptyJournal, profile: p, plans: [plan], activePlanId: plan.id });
            expect(parsed.ok).toBe(true);
            if (parsed.ok) expect(parsed.journal.plans![0].origin).toEqual(plan.origin);
          }
        }
      }
    }
  });
  it("distributes the same program's movements across the source's split options", () => {
    const p = { ...profile, experience: "Training regularly" as const };
    const four = adapted(p);
    expect(four.days.map(d => d.name)).toEqual(["Upper A", "Lower A", "Upper B", "Lower B"]);
    const signature = (days: number) => adapted({ ...p, days }).days.flatMap(d => d.entries).sort((a, b) => a.exerciseId.localeCompare(b.exerciseId));
    expect(signature(2)).toEqual(signature(4));
    expect(signature(3)).toEqual(signature(4));
    expect(adapted({ ...p, days: 3 }).days.map(d => d.name)).toEqual(["Full body", "Upper", "Lower"]);
  });
  it("changes workload for experience and goal without inventing a recomp routine", () => {
    const regular = { ...profile, experience: "Training regularly" as const };
    expect(adapted(regular).days[0].entries[0].sets).toBe(3);
    for (const experience of ["New to lifting", "Getting back into it"] as const) {
      const first = adapted({ ...profile, experience, goal: "Build strength" }).days[0].entries[0];
      expect(first.sets).toBe(2);
      expect(first.repsMin).toBe(8);
    }
    expect(adapted({ ...regular, goal: "Build strength" }).days[0].entries[0].repsMin).toBe(4);
    expect(adapted({ ...regular, goal: "Build consistency" }).days[0].entries[0].sets).toBe(2);
    expect(adapted({ ...regular, goal: "Build muscle" }).days).toEqual(adapted(regular).days);
    expect(adapted(regular).origin?.kind).toBe("adapted");
  });
  it("matches published programs to schedule, equipment, experience and goal", () => {
    expect(matchPublishedPrograms(profile)[0].id).toBe("nippard-fundamentals");
    expect(matchPublishedPrograms({ ...profile, goal: "Build consistency" })[0].id).toBe("nippard-essentials");
    expect(matchPublishedPrograms({ ...profile, days: 2, goal: "Build strength" })[0].id).toBe("bbm-express");
    expect(matchPublishedPrograms({ ...profile, days: 3, goal: "Build strength" })[0].id).toBe("bbm-foundational");
    expect(matchPublishedPrograms({ ...profile, equipment: "Dumbbells" })[0].id).toBe("ms-dumbbell-upper-lower");
    expect(matchPublishedPrograms({ ...profile, equipment: "Bodyweight" })).toEqual([]);
    expect(matchPublishedPrograms({ ...profile, days: 1 })).toEqual([]);
    expect(matchPublishedPrograms({ ...profile, experience: "Training for years" }).some(p => p.id === "nippard-fundamentals")).toBe(false);
    expect(matchPublishedPrograms({ ...profile, days: 7 }).every(p => p.matchedDays <= 5)).toBe(true);
  });
  it("keeps old journals and existing selected routines unchanged when preferences change", () => {
    expect(parseJournal({ ...emptyJournal, profile: { ...profile, goal: "Support getting leaner", trainingMode: undefined } }).ok).toBe(true);
    const original = legacyStarterPlan(profile).plan;
    expect(nextWorkout(emptyJournal, profile).entries).toEqual(original.days[0].entries);
    const data = { ...emptyJournal, plans: [original], activePlanId: original.id };
    expect(nextWorkout(data, { ...profile, days: 2, goal: "Build strength" }).entries).toEqual(original.days[0].entries);
    expect(foundation({ ...profile, equipment: "Bodyweight" }).origin?.kind).toBe("kinset");
    expect(foundation({ ...profile, equipment: "Bodyweight" }).origin?.changes.join(" ")).toContain("pulling");
  });
  it("keeps a loaded lower-body movement and accurate per-dumbbell logging", () => {
    const plan = recommendPlan(profile).plan;
    const lower = plan.days[1];
    expect(lower.entries.map(e => e.exerciseId)).toContain("dbsplit");
    const session = buildSession(profile, { name: lower.name, planName: plan.name, entries: lower.entries, unmet: [] });
    const split = session.entries.find(e => e.exerciseId === "dbsplit")!;
    expect(split.targetReps).toContain("/ side");
    expect(split.sets[0].loadSemantics).toBe("perDumbbell");
  });
  it("selects without duplicates, lost rotation, overwritten custom plans or changed active sessions", () => {
    const custom = legacyStarterPlan(profile).plan;
    const suggestion = recommendPlan(profile).plan;
    const active = buildSession(profile, nextWorkout(emptyJournal, profile));
    const original = { ...emptyJournal, plans: [custom], activePlanId: custom.id, active };
    const selected = useRecommendedPlan(original, suggestion);
    expect(selected.plans).toHaveLength(2);
    expect(selected.active).toBe(active);
    expect(selected.plans![0]).toEqual(custom);
    expect(original.plans).toHaveLength(1);
    const progressed = { ...selected, planProgress: { [suggestion.id]: 2 } };
    const again = useRecommendedPlan(progressed, { ...suggestion, id: "another-id" });
    expect(again.plans).toHaveLength(2);
    expect(again.activePlanId).toBe(suggestion.id);
    expect(again.planProgress).toEqual(progressed.planProgress);
    const reloaded = parseJournal(progressed);
    expect(reloaded.ok).toBe(true);
    if (reloaded.ok) expect(useRecommendedPlan(reloaded.journal, { ...suggestion, id: "after-reload" }).plans).toHaveLength(2);
    const edited = { ...suggestion, origin: { ...suggestion.origin!, edited: true } };
    expect(useRecommendedPlan({ ...emptyJournal, plans: [edited] }, { ...suggestion, id: "fresh" }).plans).toHaveLength(2);
  });
  it("advances the selected day only when a session is completed, independently of the weekday", () => {
    const plan = recommendPlan(profile).plan;
    const journal = { ...emptyJournal, profile, plans: [plan], activePlanId: plan.id };
    const initial = nextWorkout(journal, profile);
    const session = buildSession(profile, initial, new Date("2026-11-29T12:00:00Z"));
    expect(nextWorkout({ ...journal, active: session }, profile).name).toBe("Upper A");
    const added = applyCommand(session, { type: "completeSet", entryId: session.entries[0].entryId, setId: session.entries[0].sets[0].id, reps: 8, load: 15 });
    const finished = applyCommand(added, { type: "finish" });
    expect(nextWorkout({ ...journal, planProgress: advancePlan(journal, finished) }, profile).name).toBe("Lower A");
    expect(nextWorkout({ ...journal, active: null }, profile).name).toBe("Upper A");
  });
});

describe("build as you go", () => {
  it("adds, logs, resumes, and persists without a prebuilt plan", () => {
    const custom = { ...profile, trainingMode: "custom" as const };
    let session = buildSession(custom, nextWorkout(emptyJournal, custom));
    expect(session.entries).toEqual([]);
    session = applyCommand(session, { type: "addExercise", exerciseId: "goblet", entryId: "g", setIds: ["g1"] });
    session = applyCommand(session, { type: "addExercise", exerciseId: "floor", entryId: "f", setIds: ["f1", "f2"] });
    session = applyCommand(session, { type: "completeSet", entryId: "g", setId: "g1", reps: 10, load: 20 });
    expect(resumeIndex(session)).toBe(1);
    expect(parseJournal({ ...emptyJournal, profile: custom, active: session }).ok).toBe(true);
    expect(applyCommand(session, { type: "finish" }).entries[0].sets[0].performed).toEqual({ reps: 10, load: 20 });
  });
  it("rejects unsupported movements and duplicate set identities", () => {
    const session = buildSession(profile, { name: "Test", planName: "Test", entries: [], unmet: [] });
    expect(() => applyCommand(session, { type: "addExercise", exerciseId: "missing", entryId: "x", setIds: ["a"] })).toThrow();
    expect(() => applyCommand(session, { type: "addExercise", exerciseId: "goblet", entryId: "x", setIds: ["a", "a"] })).toThrow();
    expect(() => applyCommand(session, { type: "addExercise", exerciseId: "goblet", entryId: "x", setIds: [] })).toThrow();
  });
  it("resumes the replacement with usable rep targets", () => {
    const session = buildSession(profile, nextWorkout(emptyJournal, profile));
    const replaced = applyCommand(session, { type: "replaceExercise", entryId: session.entries[1].entryId, replacementId: "row", newEntryId: "replacement", newSetIds: ["r1", "r2", "r3"] });
    expect(replaced.entries[resumeIndex(replaced)].entryId).toBe("replacement");
    expect(replaced.entries[1].sets[0].planned?.reps).toBeGreaterThan(0);
    expect(parseJournal({ ...emptyJournal, profile, active: replaced }).ok).toBe(true);
  });
});

describe("contextual Today", () => {
  const now = new Date(2026, 10, 30, 12);
  function finished(day: number) {
    const s = buildSession(profile, nextWorkout(emptyJournal, profile), new Date(2026, 10, day, 9));
    return { ...s, status: "finished" as const, finishedAt: new Date(2026, 10, day, 10).toISOString() };
  }
  it("separates first use, resumed, finished today, and a new local week", () => {
    expect(weekContext(emptyJournal, 4, now).title).toBe("Let's get started.");
    expect(weekContext({ ...emptyJournal, sessions: [finished(29)] }, 4, now).title).toBe("A fresh week.");
    expect(weekContext({ ...emptyJournal, sessions: [finished(30)] }, 4, now).title).toBe("Work put in.");
    expect(weekContext({ ...emptyJournal, active: buildSession(profile, nextWorkout(emptyJournal, profile)) }, 4, now).title).toBe("Pick up where you left off.");
    const later = new Date(2026, 11, 4, 12);
    expect(weekContext({ ...emptyJournal, sessions: [finished(30), finished(31), finished(32)] }, 4, later).title).toBe("Finish strong.");
  });
  it("only suggests balance from actual missing regions", () => {
    expect(coverageNote([{ exerciseId: "goblet" }])).toBeNull();
    expect(coverageNote(["goblet", "rdl", "lunge"].map(exerciseId => ({ exerciseId })))).toContain("upper-body");
    expect(coverageNote(["goblet", "floor", "row"].map(exerciseId => ({ exerciseId })))).toBeNull();
  });
});

describe("setup can offer another routine", () => {
  it("cycles the gym variants and names each after its own equipment", () => {
    const variants = planVariants(profile);
    expect(variants).toHaveLength(3);
    expect(recommendPlan(profile, 0).plan.origin?.programId).toBe("kinset-upper-lower-4");
    expect(recommendPlan(profile, 1).plan.origin?.kind).toBe("adapted");
    expect(recommendPlan(profile, 2).plan.origin?.kind).toBe("kinset");
    expect(recommendPlan(profile, 2).plan.name).toContain("Gym");
    // Wrapping keeps "Show me another plan" working past the end of the list.
    expect(recommendPlan(profile, 3).plan).toEqual(recommendPlan(profile, 0).plan);
    expect(recommendPlan(profile, 3).variant).toBe(0);
  });

  it("offers a single routine where only the foundation applies, and never mislabels it", () => {
    for (const equipment of ["Dumbbells", "Bodyweight"] as const) {
      const p = { ...profile, equipment };
      expect(planVariants(p)).toHaveLength(2);
      expect(recommendPlan(p, 4).variantCount).toBe(2);
      expect(recommendPlan(p).plan.name).not.toContain("Gym");
    }
    // A one-day gym week has no adapted layout, so the alternative is the foundation —
    // which must still describe itself as a gym routine rather than a dumbbell one.
    const oneDay = { ...profile, days: 1 };
    expect(recommendPlan(oneDay).variantCount).toBe(2);
    expect(foundation(oneDay).name).toBe("Gym full body");
  });
});
