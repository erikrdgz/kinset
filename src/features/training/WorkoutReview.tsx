import { useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { completedSetCount, validPerformed, weightUnitLabel, type Command, type Session2, type SetRecord } from "../../domain";
import { Sheet } from "../../ui/Sheet";
import { SlideToFinish } from "./SlideToFinish";

export function WorkoutReview({ session, onClose, onRevise, onFinish, onDiscard }: {
  session:Session2; onClose:() => void; onRevise:(command:Command) => boolean; onFinish:() => void; onDiscard:() => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [error, setError] = useState("");
  return <Sheet title="Review workout" tall onClose={onClose} footer={<SlideToFinish tone="primary" onComplete={() => {
    if (completedSetCount(session) === 0) { onDiscard(); return; }
    if (!form.current?.reportValidity()) return false;
    if (error) return false;
    onFinish();
  }}/> }>
    <form ref={form} className="workout-review" onSubmit={event => event.preventDefault()}>
      <h2>{session.name}</h2>
      {session.entries.map(entry => <section key={entry.entryId}>
        <h3>{entry.exerciseName}</h3>
        <div className="review-columns" aria-hidden="true"><span>Set</span><span>{entry.sets[0]?.loadSemantics === "none" ? "" : weightUnitLabel(session.unit)}</span><span>Reps</span></div>
        {entry.sets.map((set, index) => set.done && set.performed ? <ReviewSet key={set.id} set={set} index={index} exercise={entry.exerciseName} onChange={(reps, load) => {
          const saved = onRevise({ type:"reviseSet", entryId:entry.entryId, setId:set.id, reps, load });
          setError(saved ? "" : "That correction could not be saved. Try again.");
        }}/> : <div key={set.id} className="review-row review-incomplete"><span>{index + 1}</span><span>—</span><span>—</span><span className="sr-only">Not completed</span></div>)}
      </section>)}
      {error && <p className="session-error" role="alert">{error}</p>}
      <button type="button" className="sheet-action" onClick={onClose}>Back to workout<ChevronRight size={18}/></button>
    </form>
  </Sheet>;
}

function ReviewSet({ set, index, exercise, onChange }: { set:SetRecord; index:number; exercise:string; onChange:(reps:number, load:number) => void }) {
  const [weight, setWeight] = useState(String(set.performed?.load ?? 0));
  const [reps, setReps] = useState(String(set.performed!.reps));
  const change = (field:"weight" | "reps", value:string) => {
    if (field === "weight") setWeight(value); else setReps(value);
    const nextWeight = field === "weight" ? value : weight;
    const nextReps = field === "reps" ? value : reps;
    if (nextWeight !== "" && nextReps !== "" && validPerformed({ load:Number(nextWeight), reps:Number(nextReps) })) onChange(Number(nextReps), Number(nextWeight));
  };
  return <div className="review-row"><span>{index + 1}</span>
    {set.loadSemantics === "none" ? <span>—</span> : <input aria-label={`${exercise} set ${index + 1} weight`} type="number" inputMode="decimal" min="0" max="2000" step="any" required value={weight} onFocus={event => event.target.select()} onChange={event => change("weight", event.target.value)}/>}
    <input aria-label={`${exercise} set ${index + 1} reps`} type="number" inputMode="numeric" min="1" max="10000" step="1" required value={reps} onFocus={event => event.target.select()} onChange={event => change("reps", event.target.value)}/>
  </div>;
}
