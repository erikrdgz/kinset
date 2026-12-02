/**
 * A synthetic lifter.
 *
 * The progression gates in `progression.ts` are claims about behaviour over months,
 * and months are the one thing a unit test cannot wait for. This builds a journal the
 * long way instead — week by week, session by session, with sessions missed and lifts
 * that stall — so the ladder can be walked end to end in milliseconds.
 *
 * It is test scaffolding, not a demo-data generator: the numbers are chosen to exercise
 * the thresholds, not to look plausible in the UI.
 */
import type { WorkoutPlan } from "../plans";
import { findExercise, type EquipmentItem } from "./exercises";
import type { Profile } from "./legacy";
import { blockOf, completedBlocks } from "./blocks";
import { levelFloor, trainingLevel, type TrainingLevel } from "./progression";
import { emptyJournal, type Journal, type Session2 } from "./schema";

/** Deterministic PRNG. A flaky simulation would be worse than no simulation. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type SimOptions = {
  profile: Profile;
  plan: WorkoutPlan;
  weeks: number;
  /** Probability a scheduled session actually happens. */
  attendance?: number;
  /** Weeks skipped wholesale — illness, holidays, life. */
  breakWeeks?: number[];
  /** Sessions after which loads stop climbing, to model a genuine plateau. */
  plateauAfter?: number;
  /**
   * Hand over the next program when the current block finishes, the way the app does.
   *
   * Without this the simulation trains one prescription forever, which is not a model of
   * anything: a plan written for a novice cannot supply the volume a later gate asks for,
   * so the ladder stalls and the stall looks like a gate bug rather than a missing
   * handover. It fires on block completion rather than on a rung, because that is what
   * `advanceBlock` does — a simulation that advances on a different trigger from the app
   * is testing something the app does not do.
   */
  replan?: (level: TrainingLevel, blocksCompleted: number) => WorkoutPlan;
  seed?: number;
  startedAt?: number;
};

const DAY = 24 * 60 * 60 * 1000;

/** A stack moves in bigger steps than a dumbbell rack. */
const stacked: EquipmentItem[] = [
  "latPulldownMachine", "shoulderPressMachine", "legPressMachine", "cableMachine",
  "chestPressMachine", "rowMachine", "legCurlMachine", "legExtensionMachine", "assistedPullUpMachine",
];

/** Smallest jump the movement plausibly supports; bodyweight work adds reps instead. */
function increment(exerciseId: string) {
  const exercise = findExercise(exerciseId);
  if (!exercise || exercise.measurement.load === "none") return 0;
  return exercise.requires.some(item => stacked.includes(item)) ? 5 : 2.5;
}

function startingLoad(exerciseId: string) {
  const exercise = findExercise(exerciseId);
  if (!exercise || exercise.measurement.load === "none") return 0;
  return exercise.browseEquipment === "Full gym" ? 40 : 15;
}

export type SimResult = {
  journal: Journal;
  sessionsLogged: number;
  sessionsMissed: number;
  /** Every plan trained, in the order they were adopted. */
  plans: WorkoutPlan[];
};

/**
 * Double progression, the same rule the app prescribes: hold the weight until every
 * working set reaches the top of its range, then add the smallest increment and drop
 * back to the bottom. Attendance and effort are noisy so the log is not a clean ramp.
 */
export function simulate(options: SimOptions): SimResult {
  const { profile, plan, weeks, attendance = 0.85, breakWeeks = [], plateauAfter = Infinity, replan, seed = 1, startedAt = Date.UTC(2026, 0, 5) } = options;
  const random = mulberry32(seed);
  const sessions: Session2[] = [];
  const load = new Map<string, number>();
  const reps = new Map<string, number>();
  let missed = 0;
  let current = plan;
  let level = levelFloor[profile.experience];
  const plans: WorkoutPlan[] = [plan];
  // Where the cycle had got to under the previous plan, so a rebuild does not restart it.
  let position = 0;

  for (let week = 0; week < weeks; week += 1) {
    if (replan) {
      const clock = startedAt + week * 7 * DAY;
      const sofar: Journal = { ...emptyJournal, profile, sessions, plans, activePlanId: current.id };
      if (blockOf(sofar, current.id)?.complete) {
        level = trainingLevel(sofar, clock);
        current = replan(level, completedBlocks(sofar).length);
        plans.push(current);
      }
    }
    if (breakWeeks.includes(week)) { missed += profile.days; continue; }
    for (let slot = 0; slot < profile.days; slot += 1) {
      if (random() > attendance) { missed += 1; continue; }
      const day = current.days[position % current.days.length];
      position += 1;
      const at = startedAt + week * 7 * DAY + slot * 2 * DAY + 18 * 60 * 60 * 1000;
      const stalled = sessions.length >= plateauAfter;

      const entries = day.entries.map((entry, order) => {
        const key = `${entry.exerciseId}`;
        const currentLoad = load.get(key) ?? startingLoad(entry.exerciseId);
        const currentReps = reps.get(key) ?? entry.repsMin;
        // One bad set in roughly six, so "every set hit the top" is earned, not given.
        const sets = Array.from({ length: entry.sets }, (_, index) => {
          const short = random() < 0.16;
          const performed = {
            reps: Math.max(entry.repsMin - 1, short ? currentReps - 1 : currentReps),
            load: currentLoad,
          };
          return {
            id: `${day.id}-${order}-${index}-${at}`,
            setType: "working" as const,
            side: "both" as const,
            loadSemantics: "combinedExternal" as const,
            planned: { reps: currentReps, load: currentLoad },
            performed,
            done: true,
            completedAt: new Date(at + index * 3 * 60 * 1000).toISOString(),
          };
        });
        const allTop = sets.every(s => (s.performed.reps ?? 0) >= entry.repsMax);
        if (!stalled) {
          if (allTop) {
            load.set(key, currentLoad + increment(entry.exerciseId));
            reps.set(key, entry.repsMin);
          } else {
            reps.set(key, Math.min(entry.repsMax, currentReps + 1));
          }
        }
        return {
          entryId: `${day.id}-${order}`,
          exerciseId: entry.exerciseId,
          exerciseName: findExercise(entry.exerciseId)?.name ?? entry.exerciseId,
          order,
          skipped: false,
          sets,
        };
      });

      sessions.push({
        id: `sim-${sessions.length}`,
        version: 1,
        type: "strength",
        status: "finished",
        name: day.name,
        startedAt: new Date(at).toISOString(),
        finishedAt: new Date(at + 55 * 60 * 1000).toISOString(),
        unit: profile.unit,
        planId: current.id,
        dayId: day.id,
        planName: current.name,
        plannedDetailAvailable: true,
        intervals: [],
        entries,
      });
    }
  }

  return {
    journal: { ...emptyJournal, profile, sessions, plans, activePlanId: current.id },
    sessionsLogged: sessions.length,
    sessionsMissed: missed,
    plans,
  };
}

/** The clock the journal ends on, so callers do not evaluate it against the real today. */
export function simulatedNow(options: Pick<SimOptions, "weeks" | "startedAt">) {
  const { weeks, startedAt = Date.UTC(2026, 0, 5) } = options;
  return startedAt + weeks * 7 * DAY;
}
