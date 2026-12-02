import { describe, expect, test } from "vitest";
import { recommendPlan } from "../features/training/recommendation";
import type { Profile } from "./legacy";
import { achievements, earnedLevel, evidence, milestones, newMilestones, trainingLevel, trainingLevels, type TrainingLevel } from "./progression";
import { buildPlan } from "../features/training/planBuilder";
import { simulate, simulatedNow } from "./simulate";

const beginner: Profile = {
  name: "Sim", goal: "Build muscle", days: 3, equipment: "Full gym",
  experience: "New to lifting", unit: "lb", weight: 185, height: "",
};

const planFor = (profile: Profile, level?: TrainingLevel) => recommendPlan(profile, 0, level).plan;

/**
 * One run of the synthetic lifter on the plan the app itself generates, evaluated on the
 * clock the journal ends on.
 *
 * These tests used to override the set counts, because the generator's plans could not
 * clear the first gate after a year of perfect attendance. The volume model fixed that, so
 * the ladder is now walked on the real prescription — which is the only version of this
 * test worth having.
 */
function run(profile: Profile, weeks: number, extra: Partial<Parameters<typeof simulate>[0]> = {}) {
  const result = simulate({ profile, plan: planFor(profile), weeks, ...extra });
  return { ...result, now: simulatedNow({ weeks }) };
}

/** The same run, with the next program handed over on each block — as the app does. */
function climb(profile: Profile, weeks: number, extra: Partial<Parameters<typeof simulate>[0]> = {}) {
  return run(profile, weeks, { replan: (level, done) => buildPlan(profile, level, done).plan, ...extra });
}

describe("what the self-reported level is worth", () => {
  test("an experienced lifter is advanced before logging anything", () => {
    const veteran = { ...beginner, experience: "Training for years" as const };
    const { journal } = run(veteran, 0);
    expect(trainingLevel(journal)).toBe("advanced");
  });

  test("each answer starts on its own rung", () => {
    const starts: [Profile["experience"], TrainingLevel][] = [
      ["New to lifting", "novice"],
      ["Getting back into it", "developing"],
      ["Training regularly", "intermediate"],
      ["Training for years", "advanced"],
    ];
    for (const [experience, expected] of starts)
      expect(trainingLevel(run({ ...beginner, experience }, 0).journal)).toBe(expected);
  });

  test("the log never demotes anyone", () => {
    const veteran = { ...beginner, experience: "Training regularly" as const };
    // A year away, then two sessions back. Still intermediate.
    const { journal, now } = run(veteran, 2, { attendance: 0.3 });
    expect(trainingLevel(journal, now + 365 * 24 * 60 * 60 * 1000)).toBe("intermediate");
  });
});

describe("a beginner walking the ladder", () => {
  test("stays novice through the first month", () => {
    const { journal, now } = run(beginner, 3);
    expect(trainingLevel(journal, now)).toBe("novice");
  });

  // Sixty simulated weeks, each one built from scratch: a few seconds of real work
  // rather than a hang. It fits inside the default budget on a developer machine and
  // does not on a shared CI runner, so the budget is stated instead of discovered.
  test("reaches developing, then intermediate, and never skips a rung", () => {
    const seen: TrainingLevel[] = [];
    for (let weeks = 1; weeks <= 60; weeks += 1) {
      const { journal, now } = climb(beginner, weeks);
      const level = trainingLevel(journal, now);
      if (level !== seen[seen.length - 1]) seen.push(level);
    }
    expect(seen[0]).toBe("novice");
    // Monotonic, and every rung is stepped on.
    for (let i = 1; i < seen.length; i += 1)
      expect(trainingLevels.indexOf(seen[i])).toBe(trainingLevels.indexOf(seen[i - 1]) + 1);
    expect(seen).toContain("developing");
    expect(seen).toContain("intermediate");
  }, 30_000);

  test("turning up without adding weight does not advance you", () => {
    const attending = run(beginner, 30, { plateauAfter: 8 });
    const progressing = run(beginner, 30);
    expect(evidence(attending.journal, attending.now).progressedLifts)
      .toBeLessThan(evidence(progressing.journal, progressing.now).progressedLifts);
    expect(trainingLevel(attending.journal, attending.now)).toBe("novice");
  });

  test("missing most sessions holds you back", () => {
    const flaky = run(beginner, 30, { attendance: 0.3, seed: 7 });
    const steady = run(beginner, 30, { attendance: 0.95, seed: 7 });
    expect(trainingLevels.indexOf(trainingLevel(flaky.journal, flaky.now)))
      .toBeLessThan(trainingLevels.indexOf(trainingLevel(steady.journal, steady.now)));
  });

  /**
   * Regression. The gates first read a TRAILING four-week window, which quietly made
   * the ladder non-monotonic: stop training and the volume evidence evaporates, so the
   * level computed today could be lower than the one computed last month. Evidence is
   * a high-water mark now.
   */
  test("a layoff never takes a rung away", () => {
    const weeks = 44;
    const { journal, now } = run(beginner, weeks);
    const earned = trainingLevel(journal, now);
    expect(earned).not.toBe("novice");
    const sixMonths = 26 * 7 * 24 * 60 * 60 * 1000;
    expect(trainingLevel(journal, now + sixMonths)).toBe(earned);
  });

  test("a break mid-way costs time but not the rung already earned", () => {
    const weeks = 40;
    const withBreak = run(beginner, weeks, { breakWeeks: [20, 21, 22, 23, 24, 25] });
    const level = trainingLevel(withBreak.journal, withBreak.now);
    expect(trainingLevels.indexOf(level)).toBeGreaterThanOrEqual(trainingLevels.indexOf("developing"));
  });
});

describe("milestones", () => {
  test("none on an empty journal", () => {
    expect(milestones(run(beginner, 0).journal)).toEqual([]);
  });

  test("fire once each, in chronological order", () => {
    const { journal, now } = run(beginner, 52);
    const found = milestones(journal, now);
    const ids = found.map(m => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    const times = found.map(m => Date.parse(m.achievedAt));
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(ids).toContain("first-session");
    expect(ids).toContain("sessions-10");
    expect(ids).toContain("program-cycle");
  });

  test("count milestones land on the session that earned them", () => {
    const { journal, now } = run(beginner, 20);
    const found = milestones(journal, now);
    const tenth = found.find(m => m.id === "sessions-10");
    const sessions = [...journal.sessions].sort((a, b) => Date.parse(a.finishedAt!) - Date.parse(b.finishedAt!));
    expect(tenth?.achievedAt).toBe(sessions[9].finishedAt);
  });

  test("a full week needs the days the user committed to", () => {
    const perfect = run({ ...beginner, days: 3 }, 6, { attendance: 1 });
    expect(milestones(perfect.journal, perfect.now).map(m => m.id)).toContain("first-full-week");
    const patchy = run({ ...beginner, days: 4 }, 6, { attendance: 0.4, seed: 3 });
    expect(milestones(patchy.journal, patchy.now).map(m => m.id)).not.toContain("four-week-streak");
  });

  test("a program cycle needs every day of the plan, not just the easy ones", () => {
    const plan = planFor(beginner);
    const { journal } = simulate({ profile: beginner, plan, weeks: 4, attendance: 1 });
    // Drop every session of the final plan day: the cycle must not complete.
    const lastDay = plan.days[plan.days.length - 1].id;
    const partial = { ...journal, sessions: journal.sessions.filter(s => s.dayId !== lastDay) };
    expect(milestones(partial, simulatedNow({ weeks: 4 })).map(m => m.id)).not.toContain("program-cycle");
    expect(milestones(journal, simulatedNow({ weeks: 4 })).map(m => m.id)).toContain("program-cycle");
  });

  /**
   * Regression. `program-cycle` read the active plan only, so once a promotion rebuilt the
   * plan the milestone re-dated itself to the newest one — a lifter who finished their
   * first cycle in week one was told about it in week fifty-six.
   */
  test("a cycle finished on an earlier plan stays finished", () => {
    const weeks = 40;
    const climbed = climb(beginner, weeks);
    expect(climbed.plans.length).toBeGreaterThan(1);
    const cycle = milestones(climbed.journal, climbed.now).find(m => m.id === "program-cycle");
    expect(cycle).toBeTruthy();
    const first = Math.min(...climbed.journal.sessions.map(s => Date.parse(s.finishedAt!)));
    expect(Date.parse(cycle!.achievedAt) - first).toBeLessThan(3 * 7 * 24 * 60 * 60 * 1000);
  });

  test("newMilestones reports only what the latest session earned", () => {
    const { journal, now } = run(beginner, 8);
    const sorted = [...journal.sessions].sort((a, b) => Date.parse(a.finishedAt!) - Date.parse(b.finishedAt!));
    const before = { ...journal, sessions: sorted.slice(0, 9) };
    const after = { ...journal, sessions: sorted.slice(0, 10) };
    expect(newMilestones(before, after, now).map(m => m.id)).toEqual(["sessions-10"]);
    expect(newMilestones(after, after, now)).toEqual([]);
  });
});

describe("the volume the generator ships", () => {
  /**
   * The regression that justified the volume model. A year of near-perfect attendance on a
   * generated plan used to leave a lifter stuck on the FIRST rung, because the plan asked
   * for about four working sets per muscle per week against a literature band of 10-20.
   */
  test("a year of training on a generated plan clears the first gate", () => {
    const weeks = 52;
    const { journal, sessionsLogged } = simulate({ profile: beginner, plan: planFor(beginner), weeks, attendance: 0.95 });
    const now = simulatedNow({ weeks });
    expect(sessionsLogged).toBeGreaterThan(130);
    expect(trainingLevel(journal, now)).not.toBe("novice");

    // And it is volume that got them there, not just attendance.
    const weekly = evidence(journal, now).weeklySetsByMuscle;
    expect([...weekly.values()].filter(sets => sets >= 5).length).toBeGreaterThanOrEqual(3);
  });
});

describe("the gates are reachable and not trivial", () => {
  test("finishing a program is an achievement of its own, every time", () => {
    const { journal, now } = climb(beginner, 52);
    const finished = achievements(journal, now).filter(a => a.kind === "program");
    expect(finished.length).toBeGreaterThan(1);
    // Numbered in order, so "program 3" means the third one.
    expect(finished.map(a => a.kind === "program" && a.index)).toEqual(finished.map((_, i) => i + 1));
    // A rung is a consequence of finishing programs, never an event the user is shown.
    expect(milestones(journal, now).map(m => m.id as string)).not.toContain("level-developing");
  });

  test("the floor is respected when walking from a higher rung", () => {
    const { journal, now } = run({ ...beginner, experience: "Getting back into it" }, 1);
    expect(earnedLevel(journal, "developing", now)).toBe("developing");
  });
});
