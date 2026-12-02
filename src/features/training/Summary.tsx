import { useState } from "react";
import { ArrowRight, Check, ChevronRight } from "lucide-react";
import { activeDuration, weightUnitLabel, completedSetCount, exerciseBest, formatDuration, formatBest, formatLoad, loadVolume, type Journal, type Session2 } from "../../domain";
import { Sheet } from "../../ui/Sheet";
import { UpNext } from "../../ui/UpNext";
import "./session.css";

export function Summary({ session, journal, nextName, onDone, onNext, onViewHistory, onSavePlan }: {
  session: Session2; journal: Journal; nextName?: string; onDone: () => void; onNext: () => void;
  onViewHistory: () => void; onSavePlan?: (name: string) => void;
}) {
  const [detail, setDetail] = useState<"sets" | "save" | null>(null);
  const [name, setName] = useState(session.name);
  const unit = session.unit;
  const elapsed = activeDuration(session);
  const done = completedSetCount(session);
  const volume = loadVolume({ ...journal, sessions: [session] }, unit);
  const records = session.entries.flatMap(entry => {
    const best = exerciseBest(journal, entry.exerciseId, unit);
    return best && entry.sets.some(s => s.done && s.completedAt === best.set.at) ? [{ name: entry.exerciseName, best }] : [];
  });
  return <div className="recap-composition">
    <header><span><Check size={18}/>Workout saved</span><time>{new Date(session.finishedAt ?? session.startedAt).toLocaleDateString(undefined, { month:"short", day:"numeric" })}</time></header>
    <div className="recap-hero"><strong aria-label={volume.includedSets ? formatLoad(volume.total, unit) : `${done} sets`}>{volume.includedSets ? volume.total.toLocaleString(undefined, { notation:volume.total >= 10000 ? "compact" : "standard", maximumFractionDigits:1 }) : done}</strong><span>{volume.includedSets ? weightUnitLabel(unit, volume.total) : "sets"}</span><p>{volume.includedSets ? "Lifted today" : "Completed today"}</p><h1>{session.name}</h1></div>
    <dl className="recap-stats">{volume.includedSets > 0 && <div><dd>{done}</dd><dt>Sets completed</dt></div>}<div><dd>{!elapsed.exact && "~"}{formatDuration(elapsed.ms)}</dd><dt>Training time</dt></div></dl>
    {records.length > 0 && <div className="recap-best"><span>Best so far</span><strong>{records[0].name}</strong><span>{formatBest(records[0].best, unit)}</span></div>}
    {nextName && <UpNext label="Up next" name={nextName} onClick={onNext}/>}
    <button className="home-start" onClick={onDone}>Done<ArrowRight size={22}/></button>
    <div className="recap-secondary"><button onClick={() => setDetail("sets")}>Review sets<ChevronRight size={16}/></button>{onSavePlan && !session.planId && <button onClick={() => setDetail("save")}>Save as a routine</button>}</div>
    {detail === "sets" && <Sheet title={session.name} onClose={() => setDetail(null)}><ul className="recap-set-list">{session.entries.filter(e => e.sets.some(s => s.done)).map(entry => <li key={entry.entryId}><h3>{entry.exerciseName}</h3>{entry.sets.map((set, i) => set.done && set.performed ? <p key={set.id}><span>Set {i+1}</span><strong>{set.loadSemantics !== "none" && `${set.performed.load ?? 0} ${weightUnitLabel(unit, set.performed.load ?? 0)} × `}{set.performed.reps} reps</strong></p> : null)}</li>)}</ul>{records.length > 1 && <section className="recap-records"><h3>Best so far</h3><ul>{records.map(r => <li key={r.name}><strong>{r.name}</strong><span>{formatBest(r.best, unit)}</span></li>)}</ul></section>}<button className="sheet-action" onClick={onViewHistory}>View history<ArrowRight size={18}/></button></Sheet>}
    {detail === "save" && onSavePlan && <Sheet title="Save as a routine" onClose={() => setDetail(null)}><form className="save-workout" onSubmit={event => { event.preventDefault(); if (name.trim()) onSavePlan(name.trim()); }}><label>Routine name<input value={name} required maxLength={50} onChange={e => setName(e.target.value)}/></label><button className="primary">Save routine</button></form></Sheet>}
  </div>;
}
export default Summary;
