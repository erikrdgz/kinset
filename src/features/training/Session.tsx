import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, ChevronRight, HelpCircle, List, Plus, Repeat, SkipForward, Timer, Undo2, X } from "lucide-react";
import { activeDuration, weightUnitLabel, assumedEquipment, CommandError, completedSetCount, findExercise, strengthExercises, canPerform, restRemaining, substitutionsFor, type Journal, type Profile, type Session2, type Command, type SessionExercise } from "../../domain";
import { resumeIndex } from "../today/model";
import { currentSet, restSuggestion } from "./setFlow";
import { workoutPhoto } from "./exercisePhoto";
import { Sheet } from "../../ui/Sheet";
import { UpNext } from "../../ui/UpNext";
import { HowTo } from "../library/HowTo";
import { SlideToFinish } from "./SlideToFinish";
import { BetweenSets } from "./BetweenSets";
import { useWakeLock } from "../../ui/useWakeLock";
import { WorkoutReview } from "./WorkoutReview";
import "./session.css";

function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  return now;
}

export function SessionWorkspace({ session, journal, profile, run, onMinimize, onFinish, onDiscard, selectedEntryId, onSelectEntry }: {
  session: Session2; journal: Journal; profile: Profile; run: (command: Command) => void;
  onMinimize: () => void; onFinish: () => void; onDiscard: () => void;
  selectedEntryId?: string; onSelectEntry: (entryId: string) => void;
}) {
  // The phone spends the whole workout face-up on a bench between sets.
  useWakeLock(true);
  const [initialEntryId] = useState(() => session.entries[resumeIndex(session)]?.entryId);
  const selected = session.entries.findIndex(e => e.entryId === (selectedEntryId ?? initialEntryId));
  const index = selected >= 0 ? selected : resumeIndex(session);
  const entry = session.entries[index];
  const [sheet, setSheet] = useState<"workout" | "exercise" | "rest" | "finish" | "add" | null>(session.entries.length ? null : "add");
  const [guide, setGuide] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [error, setError] = useState("");
  const [restSeconds, setRestSeconds] = useState<number | null>(session.restUntil ? session.restSeconds ?? null : null);
  const suggestedRest = restSeconds ?? restSuggestion(entry?.exerciseId ?? "");
  const now = useNow();
  const rest = restRemaining(session, Math.max(now, Date.now()));
  const elapsed = activeDuration(session, now);
  const reduce = useReducedMotion();
  const activeSet = entry ? currentSet(entry, journal, session.unit) : null;
  const completed = entry?.sets.filter(s => s.done) ?? [];
  const nextEntry = [...session.entries.slice(index + 1), ...session.entries.slice(0, index)].find(e => !e.skipped && e.sets.some(s => !s.done));
  const done = completedSetCount(session);
  const lastLogged = completed[completed.length - 1];
  const commitTime = useRef(0);
  /**
   * Sets still to log across the whole workout, skipped exercises excluded. When the
   * set on screen is the only one left, logging it IS finishing, so the control says so
   * rather than leaving the last rep stranded behind a review sheet.
   */
  const remaining = session.entries
    .filter(e => !e.skipped)
    .reduce((count, e) => count + e.sets.filter(set => !set.done).length, 0);
  const closing = remaining === 1;
  /**
   * The finish runs off the NEXT render, not off the click: `onFinish` reads the
   * session from the journal, and at the moment the set is logged that read would
   * still be the version without it.
   */
  const [finishing, setFinishing] = useState(false);
  useEffect(() => {
    if (finishing && remaining === 0) onFinish();
  }, [finishing, remaining, onFinish]);
  /**
   * The rest screen between two sets of the same exercise. It owns its own deadline
   * rather than reading the session's, so a rest that fails to start cannot leave the
   * screen up with nothing counting; the session timer runs alongside it for the rest
   * control and for coming back after a minimize.
   */
  const [between, setBetween] = useState<{ counter: string; load?: number; reps: number; seconds: number; until: number } | null>(null);
  useEffect(() => { if (between && now >= between.until) setBetween(null); }, [between, now]);
  useEffect(() => { setBetween(null); }, [entry?.entryId]);
  const dispatch = (command: Command) => {
    try { run(command); setError(""); return true; }
    catch (e) { setError(e instanceof CommandError ? e.message : "That change could not be saved."); return false; }
  };
  useEffect(() => { setError(""); window.scrollTo({ top: 0, behavior: "instant" }); }, [entry?.entryId]);
  const select = (id: string) => { onSelectEntry(id); setSheet(null); };
  const add = (id: string) => {
    const entryId = crypto.randomUUID();
    if (dispatch({ type: "addExercise", exerciseId: id, entryId, setIds: Array.from({ length: 3 }, () => crypto.randomUUID()) })) select(entryId);
  };
  const undo = () => {
    if (lastLogged) dispatch({ type: "uncompleteSet", entryId: entry.entryId, setId: lastLogged.id });
  };
  const restControl = <div className="lift-rest" data-running={rest > 0 || undefined}>
    <button type="button" className="lift-rest-start" onClick={() => rest > 0 ? setSheet("rest") : dispatch({ type: "startRest", seconds: suggestedRest })} aria-label={rest > 0 ? `Rest ${clock(rest)} remaining. Adjust timer` : `Start ${suggestedRest} second rest`}>
      <Timer size={18}/><span>{rest > 0 ? "Resting" : "Rest"}</span><strong className="tabular">{clock(rest > 0 ? rest : suggestedRest)}</strong>{rest <= 0 && <span className="rest-play">Start</span>}
    </button>
    {rest > 0 ? <button type="button" className="lift-icon" aria-label="Stop rest timer" onClick={() => dispatch({ type: "skipRest" })}><X size={19}/></button> : <button type="button" className="lift-rest-options" onClick={() => setSheet("rest")}>Adjust</button>}
    {rest > 0 && <span className="lift-rest-track" aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, rest / (session.restSeconds ?? suggestedRest))})` }}/></span>}
  </div>;

  return <div className="lift-screen">
    <AnimatePresence initial={false}><motion.div key={session.name} className="lift-backdrop" aria-hidden="true" initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }} transition={{ duration:reduce ? 0 : .35 }}><img src={workoutPhoto(session.name)} alt=""/></motion.div></AnimatePresence>
    <header className="lift-top"><button className="lift-icon" aria-label="Minimize workout" onClick={onMinimize}><ArrowLeft size={22}/></button><span>{session.name}</span><button className="lift-icon" aria-label="Your workout" onClick={() => setSheet("workout")}><List size={22}/></button></header>
    <div className="lift-progress" aria-label={`Exercise ${index + 1} of ${session.entries.length}`}>{session.entries.map((e, i) => <span key={e.entryId} data-current={i === index || undefined} data-done={e.sets.every(s => s.done) || undefined}><i style={{ transform: `scaleX(${e.sets.filter(s => s.done).length / Math.max(1, e.sets.length)})` }}/></span>)}</div>
    {entry ? <>

      <div className="lift-stage">
        <AnimatePresence initial={false} mode="popLayout">
          {activeSet ? <motion.div className="lift-stage-inner" key={`${entry.entryId}-${activeSet.set.id}`} initial={{ opacity: 0, y: reduce ? 0 : 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduce ? 0 : -8 }} transition={{ duration: reduce ? .1 : .18, ease: [.16, 1, .3, 1] }}>
            <SetInput key={activeSet.set.id} entry={entry} flow={activeSet} unit={session.unit} error={error} closing={closing} onGuide={() => setGuide(true)} onEdit={command => dispatch(command)} onComplete={(reps, load) => {
              // Ignore a second activation from the same rapid tap, without disabling editing.
              if (Date.now() - commitTime.current < 500) return false;
              const saved = dispatch({ type: "completeSet", entryId: entry.entryId, setId: activeSet.set.id, reps, load });
              if (saved) commitTime.current = Date.now();
              if (saved && closing) setFinishing(true);
              // Another set of this exercise still to come: rest, and show it running.
              else if (saved && entry.sets.filter(set => !set.done).length > 1) {
                dispatch({ type: "startRest", seconds: suggestedRest });
                setBetween({
                  counter: `${activeSet.index + 1}/${entry.sets.length}`,
                  load: findExercise(entry.exerciseId)?.measurement.load === "none" ? undefined : load,
                  reps, seconds: suggestedRest, until: Date.now() + suggestedRest * 1000,
                });
              }
              return saved;
            }}/>
          </motion.div> : <motion.div className="lift-stage-inner lift-completed" key={`done-${entry.entryId}`} initial={{ opacity: 0, scale: reduce ? 1 : .97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: .2, ease: [.16, 1, .3, 1] }}>
            <h1>{entry.exerciseName}</h1><div className="lift-complete-figure"><strong>{completed.length}</strong><Check size={38}/></div>
            <h2>{entry.skipped ? "Skipped for today" : "Exercise complete"}</h2>
            {nextEntry ? <UpNext label="Up next" name={nextEntry.exerciseName} onClick={() => select(nextEntry.entryId)}/> : done === 0 ? <button className="lift-primary" onClick={() => setSheet("workout")}>Choose an exercise<ArrowRight size={20}/></button> : null}
          </motion.div>}
        </AnimatePresence>
        <AnimatePresence>
          {between && <BetweenSets key="between" counter={between.counter} load={between.load} reps={between.reps}
            unit={weightUnitLabel(session.unit, between.load)} seconds={between.seconds}
            remaining={Math.ceil((between.until - now) / 1000)} onNext={() => setBetween(null)}/>}
        </AnimatePresence>
      </div>
      {!between && <div className="lift-below">
        {restControl}
        <button className="lift-review" onClick={() => setSheet("finish")}>Review workout<ArrowRight size={18}/></button>
      </div>}
    </> : <div className="lift-empty"><h1>Start with one exercise.</h1><button className="lift-primary" onClick={() => setSheet("add")}><Plus size={22}/>Add exercise</button></div>}

    {sheet === "workout" && <Sheet title={session.name} onClose={() => setSheet(null)}>
      <div className="workout-sheet-time">{clock(Math.floor(elapsed.ms / 1000))}<span>elapsed</span></div>
      {entry && <button className="sheet-action" onClick={() => setSheet("exercise")}>{entry.exerciseName} options<ChevronRight size={20}/></button>}
      <ol className="workout-list">{session.entries.map((e, i) => <li key={e.entryId}><button onClick={() => select(e.entryId)} aria-current={e.entryId === entry?.entryId ? "true" : undefined}><span>{i + 1}</span><strong>{e.exerciseName}<small>{e.skipped ? "Skipped" : `${e.sets.filter(s => s.done).length} / ${e.sets.length} sets`}</small></strong>{e.sets.every(s => s.done) ? <Check size={20}/> : <ChevronRight size={20}/>}</button></li>)}</ol>
      <button className="sheet-action" onClick={() => setSheet("add")} disabled={session.entries.length >= 20}><Plus size={20}/>Add exercise</button>
      <button className="sheet-action" onClick={() => setSheet("finish")}>Finish workout<ArrowRight size={20}/></button>
    </Sheet>}
    {sheet === "exercise" && entry && <Sheet title={entry.exerciseName} onClose={() => setSheet(null)}>
      {lastLogged && <button className="sheet-action" onClick={() => { undo(); setSheet(null); }}><Undo2 size={18}/>Undo last set</button>}
      {completed.length > 0 && <ul className="logged-set-list">{entry.sets.map((s, i) => s.done && s.performed ? <li key={s.id}><span>Set {i + 1}</span><strong>{s.loadSemantics === "none" ? "" : `${s.performed.load} ${weightUnitLabel(session.unit, s.performed.load)} × `}{s.performed.reps}</strong><button aria-label={`Edit set ${i + 1}`} onClick={() => { dispatch({ type: "uncompleteSet", entryId: entry.entryId, setId: s.id }); setSheet(null); }}>Edit</button></li> : null)}</ul>}
      <button className="sheet-action" onClick={() => { dispatch({ type: "addSet", entryId: entry.entryId, setId: crypto.randomUUID() }); setSheet(null); }}><Plus size={20}/>Add set</button>
      <button className="sheet-action" onClick={() => { setSheet(null); setReplacing(true); }}><Repeat size={20}/>Replace exercise</button>
      <button className="sheet-action" onClick={() => { dispatch({ type: "skipExercise", entryId: entry.entryId, skipped: !entry.skipped }); setSheet(null); }}><SkipForward size={20}/>{entry.skipped ? "Include this exercise" : "Skip exercise"}</button>
    </Sheet>}
    {sheet === "rest" && <Sheet title="Rest timer" onClose={() => setSheet(null)}><div className="rest-choices">{[60, 90, 120, 180].map(seconds => <button key={seconds} aria-pressed={suggestedRest === seconds} onClick={() => { setRestSeconds(seconds); dispatch({ type: "startRest", seconds }); setSheet(null); }}><strong>{clock(seconds)}</strong><span>{seconds === restSuggestion(entry?.exerciseId ?? "") ? "Suggested" : "Start rest"}</span></button>)}</div></Sheet>}
    {sheet === "finish" && <WorkoutReview session={session} onClose={() => setSheet(null)} onRevise={command => dispatch(command)} onFinish={onFinish} onDiscard={onDiscard}/> }
    {sheet === "add" && <ExercisePicker profile={profile} session={session} onClose={() => setSheet(null)} onAdd={add}/>}
    {guide && entry && <HowTo exerciseId={entry.exerciseId} onClose={() => setGuide(false)}/>}
    {replacing && entry && <ReplaceSheet session={session} entryId={entry.entryId} profile={profile} onClose={() => setReplacing(false)} onReplace={(replacementId, count) => { const newEntryId = crypto.randomUUID(); if (dispatch({ type: "replaceExercise", entryId: entry.entryId, replacementId, newEntryId, newSetIds: Array.from({ length: count }, () => crypto.randomUUID()) })) { select(newEntryId); setReplacing(false); } }}/>}
  </div>;
}

function SetInput({ entry, flow, unit, error, closing, onGuide, onEdit, onComplete }: { entry: SessionExercise; flow: NonNullable<ReturnType<typeof currentSet>>; unit: "lb" | "kg"; error: string; closing: boolean; onGuide: () => void; onEdit: (command: Command) => void; onComplete: (reps: number, load: number) => boolean }) {
  const bodyweight = findExercise(entry.exerciseId)?.measurement.load === "none";
  // A carried 0 is not a weight anybody lifted — it is the absence of history. Leaving
  // the field empty asks for the number instead of dressing a zero up as a suggestion.
  const [load, setLoad] = useState(flow.load === undefined || (!bodyweight && flow.load === 0) ? "" : String(flow.load));
  const [reps, setReps] = useState(flow.reps === undefined ? "" : String(flow.reps));
  const [invalid, setInvalid] = useState("");
  const weightInput = useRef<HTMLInputElement>(null);
  const repsInput = useRef<HTMLInputElement>(null);
  /**
   * Both fields open on what you lifted last — the set before this one, or the same set
   * last time. That is the whole point: a set you repeat is one gesture, not two
   * numbers typed again. Until you change it the value is dimmed, so it reads as
   * carried over rather than as something you entered, and focusing selects it so the
   * first digit you type replaces it. Emptying the field on focus, which is what this
   * did before, threw the suggestion away for anybody who tapped it to check.
   */
  const [touched, setTouched] = useState<{ load: boolean; reps: boolean }>({ load: false, reps: false });
  const edit = (field: "load" | "reps", value: string) => {
    if (field === "load") value = value.replace(/^0+(?=\d)/, "");
    if (field === "load") setLoad(value); else setReps(value);
    setTouched(current => ({ ...current, [field]: true }));
    setInvalid("");
    const number = value === "" ? 0 : Number(value);
    if (Number.isFinite(number) && number >= 0 && number <= (field === "load" ? 2000 : 10000)) onEdit({ type: "editSet", entryId: entry.entryId, setId: flow.set.id, [field]: number });
  };
  const complete = () => {
    if (!bodyweight && (load === "" || !Number.isFinite(Number(load)) || Number(load) < 0 || Number(load) > 2000)) { setInvalid("Enter your weight."); weightInput.current?.focus(); return false; }
    if (!Number.isSafeInteger(Number(reps)) || Number(reps) <= 0 || Number(reps) > 10000) { setInvalid("Enter your reps."); repsInput.current?.focus(); return false; }
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    return onComplete(Number(reps), bodyweight ? 0 : Number(load));
  };
  const finalSet = entry.sets.filter(set => !set.done).length === 1;
  // Three states, in order of how far the gesture carries you.
  const action = closing ? "Finish workout" : finalSet ? "Complete exercise" : "Next set";
  return <form className="lift-form" onSubmit={e => e.preventDefault()}>
    <div className="lift-set" data-bodyweight={bodyweight || undefined}>
      <div className="lift-context">
        <h1>{entry.exerciseName}</h1>
        <button type="button" className="lift-how" onClick={onGuide} aria-label={`How to do ${entry.exerciseName}`}><HelpCircle size={19}/><span>How to</span></button>
      </div>
      <div className="lift-sets" aria-live="polite" aria-atomic="true">
        <span className="lift-sets-count" aria-label={`Set ${flow.index + 1} of ${entry.sets.length}`}>
          <b>{flow.index + 1}</b><i aria-hidden="true">/</i>{entry.sets.length}
        </span>
        <span className="lift-sets-pips" aria-hidden="true">
          {entry.sets.map((set, i) => (
            <span key={set.id} data-state={set.done ? "done" : i === flow.index ? "now" : "todo"}/>
          ))}
        </span>
      </div>
      {!bodyweight && <label className="lift-weight">
        <span className="sr-only">Weight in {weightUnitLabel(unit)}</span>
        <span className="lift-weight-value">
          <input className="lift-value" data-carried={!touched.load || undefined} ref={weightInput} aria-label="Weight" value={load} onChange={e => edit("load", e.target.value)} onFocus={e => e.target.select()} type="text" inputMode="decimal" enterKeyHint="next" placeholder="0" autoComplete="off" spellCheck={false} maxLength={6} data-long={load.length > 3 || undefined} data-digits={load.length} style={{ width: `calc(${Math.max(1, load.length)}ch - ${Math.max(0, load.length - 1) * .075}em)` }} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); repsInput.current?.focus(); } }}/>
          <span>{weightUnitLabel(unit, Number(load))}</span>
        </span>
      </label>}
      <div className="lift-reps">
        <span className="lift-target">{entry.targetReps ? `${entry.targetReps} target` : ''}</span>
        <label className="lift-reps-value"><input className="lift-value" data-carried={!touched.reps || undefined} ref={repsInput} aria-label="Reps" value={reps} onChange={e => edit("reps", e.target.value)} onFocus={e => e.target.select()} type="text" inputMode="numeric" enterKeyHint="done" autoComplete="off" maxLength={5} data-long={reps.length > 3 || undefined} style={{ width: `calc(${Math.max(1, reps.length)}ch - ${Math.max(0, reps.length - 1) * .06}em)` }}/><span>reps</span></label>
      </div>
    </div>
    {(invalid || error) && <p className="lift-error" role="alert">{invalid || error}</p>}
    <SlideToFinish tone="primary" action={action} prompt={action} completedText={closing ? "Workout finished" : "Set completed"} onComplete={complete}/>
  </form>;
}

function clock(seconds: number) { return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`; }
export default SessionWorkspace;

function ReplaceSheet({
  session,
  entryId,
  profile,
  onClose,
  onReplace,
}: {
  session: Session2;
  entryId: string;
  profile: Profile;
  onClose: () => void;
  onReplace: (replacementId: string, setCount: number) => void;
}) {
  const entry = session.entries.find((e) => e.entryId === entryId)!;
  const completed = entry.sets.filter((s) => s.done).length;
  const remaining = entry.sets.length - completed;
  const options = useMemo(
    () => substitutionsFor(entry.exerciseId, assumedEquipment(profile.equipment)),
    [entry.exerciseId, profile.equipment],
  );

  return (
    <Sheet title={`Replace ${entry.exerciseName}`} onClose={onClose}>
      {completed > 0 && (
        <p className="notice-inline" role="note">
          Your {completed} completed set{completed === 1 ? "" : "s"} stay in the
          record. The replacement takes over the remaining {remaining}.
        </p>
      )}
      {options.length ? (
        <ul className="replace-list">
          {options.map((option) => (
            <li key={option.exercise.id}>
              <button
                onClick={() => onReplace(option.exercise.id, Math.max(remaining, 1))}
              >
                <span>
                  <strong>{option.exercise.name}</strong>
                  <small>{option.reason}</small>
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty-inline">
          <p>
            <strong>No matching movement is available.</strong>
          </p>
        </div>
      )}
    </Sheet>
  );
}


function ExercisePicker({ profile, session, onClose, onAdd }: { profile: Profile; session: Session2; onClose: () => void; onAdd: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const available = assumedEquipment(profile.equipment);
  const options = strengthExercises.filter(e => e.measurement.kind === "reps" && canPerform(e, available) && `${e.name} ${e.browseGroup}`.toLowerCase().includes(query.toLowerCase()));
  return <Sheet title="Add exercise" onClose={onClose}>
    <label className="exercise-search">Find an exercise<input value={query} onChange={e => setQuery(e.target.value)} placeholder="Name or muscle group"/></label>
    <ul className="exercise-picker">{options.map(e => <li key={e.id}><button disabled={session.entries.some(entry => entry.exerciseId === e.id)} onClick={() => onAdd(e.id)}><span><strong>{e.name}</strong><small>{e.browseGroup}</small></span>{session.entries.some(entry => entry.exerciseId === e.id) ? <Check size={18} aria-label="Added"/> : <Plus size={20} aria-label="Add"/>}</button></li>)}</ul>
    {!options.length && <p>No exercises match. Try another name.</p>}
  </Sheet>;
}
