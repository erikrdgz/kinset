import { motion, useReducedMotion } from "motion/react";
import { ArrowRight } from "lucide-react";
import "./between-sets.css";

/**
 * The beat between sets.
 *
 * Logging a set used to swap one set of inputs for the next, 180ms apart, which left
 * the moment unmarked and left resting to a separate deliberate tap on a control most
 * people never touched. This takes the screen for the length of the rest instead: the
 * clock running down, the set you just put away, and the next set waiting at the
 * bottom. It hands back on its own when the clock reaches zero, so the only reason to
 * touch it is to go early — which is also why there is no dismiss anywhere else on it.
 *
 * The depleting rule is the whole animation. It is a scaleX on a solid block with a
 * one-second linear transition, so it glides between ticks instead of stepping with
 * them, and it is the one thing moving on a screen you are looking at while breathing.
 */
export function BetweenSets({ counter, load, reps, unit, seconds, remaining, onNext }: {
  counter: string; load?: number; reps: number; unit: string;
  seconds: number; remaining: number; onNext: () => void;
}) {
  const reduce = useReducedMotion();
  // The deadline is set a tick before the clock that reads it, so without the clamp
  // the first frame shows one second more than the rest it is counting.
  const left = Math.min(seconds, Math.max(0, remaining));
  return <motion.div className="between-sets"
    initial={{ y: reduce ? 0 : "100%", opacity: reduce ? 0 : 1 }}
    animate={{ y: 0, opacity: 1 }}
    exit={{ opacity: 0, y: reduce ? 0 : "-6%" }}
    transition={{ duration: reduce ? .12 : .44, ease: [.16, 1, .3, 1] }}>
    <div className="between-head"><small>Rest</small><span className="between-counter">{counter}</span></div>
    <p className="between-clock tabular" aria-hidden="true">{clock(left)}</p>
    <span className="between-rule" aria-hidden="true">
      <i style={{ transform: `scaleX(${seconds ? left / seconds : 0})` }}/>
    </span>
    <p className="between-figure">
      {load === undefined ? null : <><b>{load}</b><span>{unit}</span><i aria-hidden="true">×</i></>}
      <b>{reps}</b>
    </p>
    <button type="button" className="lift-primary between-next" onClick={onNext}>Next set<ArrowRight size={22}/></button>
    <span className="sr-only" role="status">Rest {clock(seconds)}</span>
  </motion.div>;
}

function clock(seconds: number) { return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`; }
export default BetweenSets;
