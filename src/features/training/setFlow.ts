import { findExercise, type Journal, type SessionExercise, type Unit } from '../../domain';
import { previousPerformance } from './workout';

/** Only the first unfinished set is offered. Suggestions remain unlogged until confirmed. */
export function currentSet(entry: SessionExercise, journal: Journal, unit: Unit) {
  const index = entry.sets.findIndex(set => !set.done);
  const set = entry.sets[index];
  if (!set || entry.skipped) return null;
  const previous = previousPerformance(journal, entry.exerciseId, unit, index);
  const last = entry.sets.slice(0, index).reverse().find(s => s.done && s.performed)?.performed;
  const load = set.input?.load ?? last?.load ?? (previous && !previous.ambiguous ? Math.round(previous.converted * 10) / 10 : undefined);
  const reps = set.input?.reps ?? last?.reps ?? previous?.reps ?? set.planned?.reps ?? findExercise(entry.exerciseId)?.defaultReps.min;
  return { set, index, previous, load, reps };
}

export function restSuggestion(exerciseId: string) {
  const exercise = findExercise(exerciseId);
  return exercise && ['Chest', 'Back', 'Legs'].includes(exercise.browseGroup) ? 120 : 90;
}
