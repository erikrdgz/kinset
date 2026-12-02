/**
 * Advancement.
 *
 * Kinset is a logging app, so the log is the only honest evidence of training age.
 * Two rules follow from that:
 *
 * - What the user said about themselves at signup sets the FLOOR, immediately and in
 *   full. Somebody who has lifted for years gets an advanced plan on day one; making
 *   them earn it from an empty journal would be an insult and they would leave.
 * - The log can only raise that floor. Nothing here demotes anyone. A quiet month is a
 *   quiet month, not evidence that somebody forgot how to squat.
 *
 * Everything below is recomputed from the journal rather than stored. There is no
 * progression state to migrate, diverge or repair, and a restored export arrives with
 * its milestones intact.
 */
import { completedBlocks } from "./blocks";
import { findExercise } from "./exercises";
import { experienceLevels, type Experience } from "./legacy";
import { completedSessions, completedWorkingSets } from "./metrics";
import type { Journal } from "./schema";

export const trainingLevels = ["novice", "developing", "intermediate", "advanced"] as const;
export type TrainingLevel = (typeof trainingLevels)[number];

const WEEK = 7 * 24 * 60 * 60 * 1000;

/** The self-reported answer, mapped onto the ladder it starts you on. */
export const levelFloor: Record<Experience, TrainingLevel> = {
  "New to lifting": "novice",
  "Getting back into it": "developing",
  "Training regularly": "intermediate",
  "Training for years": "advanced",
};

/**
 * What the log must show to earn the next rung.
 *
 * `weeks` is elapsed calendar time since the first logged session, not weeks attended:
 * training age is partly just time under the bar, and compressing six months of
 * adaptation into six weeks of heroic attendance is not the same thing.
 *
 * `progressedLifts` is the load-progression requirement — turning up is not advancing.
 * `weeklySets`/`muscles` is the tolerance requirement: the next rung prescribes more
 * volume, so the log has to show the current volume is already being absorbed.
 */
type Gate = { blocks: number; sessions: number; weeks: number; progressedLifts: number; weeklySets: number; muscles: number };

/**
 * `blocks` is the one the user would recognise: you move up by finishing programs. The
 * rest are floors that stop a block completed on one session a week from counting for
 * as much as one that was actually trained.
 */
const gates: Record<Exclude<TrainingLevel, "advanced">, Gate> = {
  novice: { blocks: 1, sessions: 12, weeks: 4, progressedLifts: 2, weeklySets: 5, muscles: 3 },
  developing: { blocks: 2, sessions: 40, weeks: 14, progressedLifts: 4, weeklySets: 8, muscles: 4 },
  intermediate: { blocks: 4, sessions: 110, weeks: 40, progressedLifts: 6, weeklySets: 12, muscles: 5 },
};

export type Evidence = {
  /** Programs finished. The only part of this the user ever sees a version of. */
  blocks: number;
  sessions: number;
  weeks: number;
  progressedLifts: number;
  /** Best sustained four-week average, per primary muscle. Each gate sets its own bar. */
  weeklySetsByMuscle: Map<string, number>;
};

/**
 * Comparable within one movement only. A dumbbell curl's 30 and a leg press's 300 are
 * not on the same scale, so this never compares across exercises — it only asks whether
 * one movement's best got better. Unloaded movements progress by reps.
 */
const score = (set: { load: number; reps: number }) => (set.load > 0 ? set.load : set.reps);

/**
 * A lift counts as progressed when the best of its later half beats the best of its
 * earlier half. Halves rather than first-vs-last, so one good day or one bad day on
 * either end cannot decide it.
 */
function progressedLifts(journal: Journal) {
  const byExercise = new Map<string, { at: number; value: number }[]>();
  for (const set of completedWorkingSets(journal)) {
    const at = Date.parse(set.at);
    if (!Number.isFinite(at)) continue;
    const list = byExercise.get(set.exerciseId) ?? [];
    list.push({ at, value: score(set) });
    byExercise.set(set.exerciseId, list);
  }
  let count = 0;
  for (const list of byExercise.values()) {
    if (list.length < 6) continue;
    list.sort((a, b) => a.at - b.at);
    const half = Math.floor(list.length / 2);
    const early = Math.max(...list.slice(0, half).map(s => s.value));
    const late = Math.max(...list.slice(half).map(s => s.value));
    if (late > early) count += 1;
  }
  return count;
}

/**
 * The best four-week stretch the log has ever held, per primary muscle.
 *
 * Peak rather than trailing. A trailing window reads as "are you absorbing this volume
 * right now", which sounds reasonable and is wrong: it makes the whole ladder
 * non-monotonic, so a fortnight's flu takes a rung away. Tolerance for a workload is
 * something you demonstrate once. Nothing here is allowed to take it back.
 */
function peakWeeklySets(journal: Journal) {
  const sets = completedWorkingSets(journal)
    .map(set => ({ at: Date.parse(set.at), muscles: findExercise(set.exerciseId)?.primaryMuscles ?? [] }))
    .filter(entry => Number.isFinite(entry.at))
    .sort((a, b) => a.at - b.at);
  if (!sets.length) return new Map<string, number>();

  const first = sets[0].at;
  const lastWeek = Math.floor((sets[sets.length - 1].at - first) / WEEK);
  const byMuscle = new Map<string, number[]>();
  for (const entry of sets) {
    const week = Math.floor((entry.at - first) / WEEK);
    for (const muscle of entry.muscles) {
      const weeks = byMuscle.get(muscle) ?? Array.from({ length: lastWeek + 1 }, () => 0);
      weeks[week] += 1;
      byMuscle.set(muscle, weeks);
    }
  }

  const peak = new Map<string, number>();
  for (const [muscle, weeks] of byMuscle) {
    let best = 0;
    // Every four-week window, including the partial one at the start: four weeks of
    // real training should not be discounted for having no fifth week behind it.
    for (let start = 0; start <= Math.max(0, weeks.length - 1); start += 1) {
      const window = weeks.slice(start, start + 4);
      if (window.length < 4 && weeks.length >= 4) break;
      best = Math.max(best, window.reduce((sum, n) => sum + n, 0) / Math.max(window.length, 1));
    }
    peak.set(muscle, best);
  }
  return peak;
}

export function evidence(journal: Journal, now = Date.now()): Evidence {
  const done = completedSessions(journal);
  const times = done
    .map(s => Date.parse(s.finishedAt ?? s.startedAt))
    .filter(Number.isFinite);
  const first = times.length ? Math.min(...times) : now;
  const weeklySetsByMuscle = peakWeeklySets(journal);
  return {
    blocks: completedBlocks(journal).length,
    sessions: done.length,
    weeks: Math.max(0, (now - first) / WEEK),
    progressedLifts: progressedLifts(journal),
    weeklySetsByMuscle,
  };
}

/**
 * Walk the ladder from the floor upward, stopping at the first gate the log does not
 * clear. Walking rather than jumping means a user cannot skip a rung by satisfying a
 * distant threshold without the ones beneath it.
 */
export function earnedLevel(journal: Journal, floor: TrainingLevel, now = Date.now()): TrainingLevel {
  const ev = evidence(journal, now);
  let level = floor;
  for (;;) {
    if (level === "advanced") return level;
    const gate = gates[level];
    const musclesAtVolume = [...ev.weeklySetsByMuscle.values()].filter(sets => sets >= gate.weeklySets).length;
    const cleared =
      ev.blocks >= gate.blocks &&
      ev.sessions >= gate.sessions &&
      ev.weeks >= gate.weeks &&
      ev.progressedLifts >= gate.progressedLifts &&
      musclesAtVolume >= gate.muscles;
    if (!cleared) return level;
    level = trainingLevels[trainingLevels.indexOf(level) + 1];
  }
}

/** The level a plan should be built for: the floor, raised by whatever the log earned. */
export function trainingLevel(journal: Journal, now = Date.now()): TrainingLevel {
  const experience = journal.profile?.experience;
  const floor = experience && experienceLevels.includes(experience) ? levelFloor[experience] : "novice";
  return earnedLevel(journal, floor, now);
}

export const milestoneIds = [
  "first-session",
  "sessions-10",
  "sessions-25",
  "sessions-50",
  "sessions-100",
  "sessions-250",
  "first-full-week",
  "four-week-streak",
  "program-cycle",
] as const;
export type MilestoneId = (typeof milestoneIds)[number];

export type Milestone = { id: MilestoneId; achievedAt: string };

/** Completed sessions oldest first, with their finish times already parsed. */
function timeline(journal: Journal) {
  return completedSessions(journal)
    .map(session => ({ session, at: Date.parse(session.finishedAt ?? session.startedAt) }))
    .filter(entry => Number.isFinite(entry.at))
    .sort((a, b) => a.at - b.at);
}

const countMilestones: [MilestoneId, number][] = [
  ["first-session", 1], ["sessions-10", 10], ["sessions-25", 25],
  ["sessions-50", 50], ["sessions-100", 100], ["sessions-250", 250],
];

/**
 * Weeks are counted from the first session rather than from Monday: somebody who starts
 * on a Thursday has not failed their first week by Sunday.
 */
function weekBuckets(entries: { at: number }[]) {
  if (!entries.length) return [];
  const start = entries[0].at;
  const buckets: number[] = [];
  for (const entry of entries) {
    const index = Math.floor((entry.at - start) / WEEK);
    buckets[index] = (buckets[index] ?? 0) + 1;
  }
  for (let i = 0; i < buckets.length; i += 1) buckets[i] ??= 0;
  return buckets;
}

/**
 * Every milestone the journal can prove, with when it happened. Derived, so calling
 * this twice on the same journal returns the same answer — the UI celebrates by
 * diffing the set across a finished session, not by trusting a stored flag.
 */
export function milestones(journal: Journal, now = Date.now()): Milestone[] {
  const entries = timeline(journal);
  if (!entries.length) return [];
  const iso = (at: number) => new Date(at).toISOString();
  const found: Milestone[] = [];

  for (const [id, threshold] of countMilestones)
    if (entries.length >= threshold) found.push({ id, achievedAt: iso(entries[threshold - 1].at) });

  // A planned week met in full, and four of them running. `days` is what the user
  // committed to, so this measures them against their own promise, not a default.
  const planned = journal.profile?.days ?? 0;
  if (planned > 0) {
    const buckets = weekBuckets(entries);
    let streak = 0;
    for (let week = 0; week < buckets.length; week += 1) {
      if (buckets[week] < planned) { streak = 0; continue; }
      streak += 1;
      const at = entries[0].at + (week + 1) * WEEK - 1;
      if (streak === 1 && !found.some(m => m.id === "first-full-week"))
        found.push({ id: "first-full-week", achievedAt: iso(at) });
      if (streak === 4 && !found.some(m => m.id === "four-week-streak"))
        found.push({ id: "four-week-streak", achievedAt: iso(at) });
    }
  }

  // One cycle of a plan: every day of it trained at least once. The limiting day decides,
  // so skipping leg day forever never completes a cycle. Every plan in the journal counts,
  // not only the active one — a lifter whose plan is rebuilt when they earn a rung has
  // still completed the cycle they finished months earlier, and looking at the active plan
  // alone re-dated this to whichever rebuild happened last.
  const cycles = (journal.plans ?? [])
    .filter(plan => plan.days.length)
    .map(plan => {
      const seen = new Map<string, number>();
      for (const { session, at } of entries) {
        if (session.planId !== plan.id || !session.dayId) continue;
        seen.set(session.dayId, at);
        if (plan.days.every(day => seen.has(day.id))) return at;
      }
      return undefined;
    })
    .filter((at): at is number => at !== undefined);
  if (cycles.length) found.push({ id: "program-cycle", achievedAt: iso(Math.min(...cycles)) });

  void now;

  return found.sort((a, b) => Date.parse(a.achievedAt) - Date.parse(b.achievedAt));
}

/**
 * Something worth stopping the screen for.
 *
 * Milestones are a closed list, so they can only ever fire once each. Finishing a
 * program is not: there is always another one, which is the whole point of counting
 * blocks instead of handing out ranks. A single type covers both so the celebration
 * does not have to care which it is holding.
 */
export type Achievement =
  | { kind: "milestone"; id: MilestoneId; at: string }
  | { kind: "program"; index: number; at: string; endedBy: "weeks" | "stall" };

export function achievements(journal: Journal, now = Date.now()): Achievement[] {
  const earned: Achievement[] = milestones(journal, now)
    .map(milestone => ({ kind: "milestone" as const, id: milestone.id, at: milestone.achievedAt }));
  for (const block of completedBlocks(journal))
    earned.push({ kind: "program", index: block.index, at: block.completedAt!, endedBy: block.endedBy! });
  return earned.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** A stable identity per achievement, so the same one is never celebrated twice. */
export const achievementKey = (achievement: Achievement) =>
  achievement.kind === "milestone" ? `milestone:${achievement.id}` : `program:${achievement.index}`;

/** What a just-finished session earned. Empty is the normal case. */
export function newAchievements(before: Journal, after: Journal, now = Date.now()): Achievement[] {
  const had = new Set(achievements(before, now).map(achievementKey));
  return achievements(after, now).filter(achievement => !had.has(achievementKey(achievement)));
}

/** What a just-finished session earned, for the celebration. Empty is the normal case. */
export function newMilestones(before: Journal, after: Journal, now = Date.now()): Milestone[] {
  const had = new Set(milestones(before, now).map(m => m.id));
  return milestones(after, now).filter(m => !had.has(m.id));
}
