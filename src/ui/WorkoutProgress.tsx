import { type Session2 } from '../domain';

export function workoutCompletion(session?: Session2 | null, plannedSets = 0) {
  if (!session) return { completed:0, total:plannedSets, percent:0 };
  const sets = session.entries.flatMap(entry => entry.skipped ? entry.sets.filter(set => set.done) : entry.sets);
  const completed = sets.filter(set => set.done).length;
  return { completed, total:sets.length, percent:sets.length ? Math.round(completed / sets.length * 100) : 0 };
}

/**
 * How far through the workout you are, as sets rather than a percentage.
 *
 * A ring reading "100%" told you the share and hid the thing you actually act on —
 * how many sets are left. A segment per set says both at a glance, and it is a figure
 * and a bar rather than a soft dial, which is the rest of the app's language.
 */
export function WorkoutProgress({ session, plannedSets = 0 }: { session?:Session2 | null; plannedSets?:number }) {
  const { completed, total, percent } = workoutCompletion(session, plannedSets);
  return <div className="set-bar" role="progressbar" aria-label="Workout progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${completed} of ${total} sets logged, ${percent} percent`}>
    <span className="set-bar-count" aria-hidden="true"><b>{completed}</b><i>/</i>{total}</span>
    <span className="set-bar-track" aria-hidden="true">
      {Array.from({ length: Math.max(total, 1) }, (_, i) => <span key={i} data-done={i < completed || undefined}/>)}
    </span>
  </div>;
}
