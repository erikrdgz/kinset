/**
 * The words on the celebration screen.
 *
 * ERIK: this file is the whole vocabulary — every string the celebration shows comes
 * from here and nowhere else. What is in it now is deliberately flat: the figure that
 * was reached and a factual label for what it counts. None of it is written, because
 * the voice is yours. Change the strings here and the screen changes.
 *
 * `value` is the figure, and it is the thing the screen is built around — big, with
 * depth. `name` sits under it. Keep `name` short; it is set in condensed caps and the
 * layout gives it one or two words before it wraps.
 */
import type { Achievement } from "../../domain/progression";

export type AchievementCopy = { value: string; name: string };

const milestoneCopy: Record<string, AchievementCopy> = {
  "first-session": { value: "1", name: "First workout" },
  "sessions-10": { value: "10", name: "Workouts logged" },
  "sessions-25": { value: "25", name: "Workouts logged" },
  "sessions-50": { value: "50", name: "Workouts logged" },
  "sessions-100": { value: "100", name: "Workouts logged" },
  "sessions-250": { value: "250", name: "Workouts logged" },
  "first-full-week": { value: "1", name: "Full week" },
  "four-week-streak": { value: "4", name: "Week streak" },
  "program-cycle": { value: "1", name: "Full rotation" },
};

export function achievementCopy(achievement: Achievement): AchievementCopy {
  if (achievement.kind === "program") return { value: String(achievement.index), name: "Program complete" };
  return milestoneCopy[achievement.id] ?? { value: "", name: achievement.id };
}

/**
 * The label under the next program's name on the final celebration card. Same as above:
 * placeholder, factual, yours to replace.
 */
export const nextProgramLabel = "Next program";
