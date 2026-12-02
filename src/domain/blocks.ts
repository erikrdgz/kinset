/**
 * Training blocks.
 *
 * A block is one plan, trained for a while, and finished. It is the unit the app
 * advances in — not a rank. The distinction matters: a ladder of named tiers tells you
 * what you ARE and implies a top rung you eventually hit, while a run of completed
 * blocks only tells you what you have DONE and never runs out. The four levels in
 * `progression.ts` survive because they are what sets the volume, but they are an
 * internal dial, never a label the user is shown.
 *
 * So "finish a program, get the next one" is the loop, and clearing a gate is a
 * side-effect of finishing blocks rather than an event of its own.
 *
 * When a block ends
 * -----------------
 * There is no number in the literature for this. What the evidence supports is that
 * planned variation in blocks beats changing things at random, that practice clusters
 * somewhere in four to twelve weeks, and that a stall is a better reason to change than
 * the calendar. So: a target length that grows with the level, and an early finish when
 * the lifts stop moving. A novice adapts fast off almost anything and needs variation
 * least, which is why their block is the shortest rather than the longest.
 */
import { completedSessions, completedWorkingSets } from "./metrics";
import type { TrainingLevel } from "./progression";
import type { Journal, Session2 } from "./schema";

const WEEK = 7 * 24 * 60 * 60 * 1000;

/** Training weeks a block runs for, before a stall can end it early. */
export const blockWeeks: Record<TrainingLevel, number> = {
  novice: 8,
  developing: 8,
  intermediate: 10,
  advanced: 12,
};

/** The target for a plan that does not say what level it was built for. */
const DEFAULT_TARGET = blockWeeks.novice;

/**
 * Training weeks before a stall may end a block early, and the number of lifts that
 * must have moved by then. Four weeks because nothing is legible before that, and two
 * lifts because it is a floor for "something is working", not a performance standard.
 */
const STALL_AFTER = 4;
const STALL_LIFTS = 2;

export type Block = {
  /** 1-based, in the order blocks were started. What the user would call "program 3". */
  index: number;
  planId: string;
  planName: string;
  startedAt: string;
  /** Weeks in which at least one session was logged. A break does not age a block. */
  trainingWeeks: number;
  sessions: number;
  /** Training weeks this block was written to run for. */
  target: number;
  complete: boolean;
  completedAt: string | null;
  endedBy: "weeks" | "stall" | null;
};

const at = (session: Session2) => Date.parse(session.finishedAt ?? session.startedAt);

/**
 * Lifts whose best got better across this block, by the same halves rule the gates use.
 * Scoped to the block, because a stall is a question about the program you are on now,
 * not about your whole training history.
 */
function progressedWithin(sessions: Session2[]) {
  const byExercise = new Map<string, { at: number; value: number }[]>();
  for (const set of completedWorkingSets({ sessions } as Journal)) {
    const when = Date.parse(set.at);
    if (!Number.isFinite(when)) continue;
    const list = byExercise.get(set.exerciseId) ?? [];
    list.push({ at: when, value: set.load > 0 ? set.load : set.reps });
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
 * Every block the journal can prove, oldest first.
 *
 * Derived from the sessions, like everything else here, so there is no block state to
 * store, migrate or repair, and an imported export arrives with its history intact.
 */
export function blocks(journal: Journal): Block[] {
  const ordered = completedSessions(journal)
    .filter(session => session.planId && Number.isFinite(at(session)))
    .sort((a, b) => at(a) - at(b));

  const grouped = new Map<string, Session2[]>();
  for (const session of ordered) {
    const list = grouped.get(session.planId!) ?? [];
    list.push(session);
    grouped.set(session.planId!, list);
  }

  const plans = journal.plans ?? [];
  return [...grouped.entries()].map(([planId, sessions], index) =>
    evaluate(index + 1, planId, plans.find(plan => plan.id === planId), sessions));
}

/**
 * One plan's block, from the sessions logged against it.
 *
 * Separate from `blocks` so a caller that only cares about the plan being trained now
 * can ask about that one. Judging every plan in the journal to answer a question about
 * the current one turns a per-session check into a walk of the whole history.
 */
export function evaluate(
  index: number,
  planId: string,
  plan: { name: string; origin?: { level?: TrainingLevel } } | undefined,
  sessions: Session2[],
): Block {
  {
    const target = plan?.origin?.level ? blockWeeks[plan.origin.level] : DEFAULT_TARGET;
    const first = at(sessions[0]);
    // Distinct weeks with a session in them, so three weeks of flu do not finish a block.
    const weekOf = (session: Session2) => Math.floor((at(session) - first) / WEEK);
    const seen = new Set<number>();

    let completedAt: string | null = null;
    let endedBy: Block["endedBy"] = null;
    // Weeks the block actually ran for, which is not the same as weeks the plan has
    // sessions on it: a block that stalled at four weeks ran four, whatever was logged
    // against that plan afterwards.
    let ranFor = 0;
    for (let i = 0; i < sessions.length; i += 1) {
      seen.add(weekOf(sessions[i]));
      const weeks = seen.size;
      const finished = sessions[i].finishedAt ?? sessions[i].startedAt;
      if (weeks >= target) { completedAt = finished; endedBy = "weeks"; ranFor = weeks; break; }
      // Only judged on a week boundary: asking after every session would call a stall
      // on a Tuesday and un-call it on the Thursday.
      const lastOfWeek = i + 1 === sessions.length || weekOf(sessions[i + 1]) > weekOf(sessions[i]);
      if (weeks >= STALL_AFTER && lastOfWeek && progressedWithin(sessions.slice(0, i + 1)) < STALL_LIFTS) {
        completedAt = finished;
        endedBy = "stall";
        ranFor = weeks;
        break;
      }
    }

    return {
      index,
      planId,
      planName: plan?.name ?? sessions[0].planName ?? "",
      startedAt: sessions[0].finishedAt ?? sessions[0].startedAt,
      trainingWeeks: completedAt ? ranFor : new Set(sessions.map(weekOf)).size,
      sessions: sessions.length,
      target,
      complete: completedAt !== null,
      completedAt,
      endedBy,
    };
  }
}

/** The block for the plan being trained now, without judging the rest of the journal. */
export function blockOf(journal: Journal, planId: string): Block | null {
  const sessions = completedSessions(journal)
    .filter(session => session.planId === planId && Number.isFinite(at(session)))
    .sort((a, b) => at(a) - at(b));
  if (!sessions.length) return null;
  return evaluate(1, planId, (journal.plans ?? []).find(plan => plan.id === planId), sessions);
}

export const completedBlocks = (journal: Journal) => blocks(journal).filter(block => block.complete);

/** The block being trained now: the newest one that has not finished. */
export function currentBlock(journal: Journal): Block | null {
  const all = blocks(journal);
  for (let i = all.length - 1; i >= 0; i -= 1) if (!all[i].complete) return all[i];
  return null;
}
