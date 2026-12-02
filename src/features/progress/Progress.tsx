import { useId, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, ChevronDown, ChevronRight } from "lucide-react";
import {
  activeDuration, weightUnitLabel,
  completedSessions,
  exerciseTrend,
  formatDuration,
  formatLoad,
  loadVolume,
  muscleNames,
  workingSetsByMuscle,
  type Journal,
  type Profile,
  type Unit,
} from "../../domain";
import { bodyWeightKg, estimateTrainingEnergy, type EnergyEstimate } from "../../domain/energy";
import { ActivityMonths } from "../../ui/ActivityMonths";
import { Sheet } from "../../ui/Sheet";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import "./progress.css";

const periods = [
  { id: "week", label: "Week", days: 7, buckets: 7 },
  { id: "month", label: "Month", days: 30, buckets: 10 },
  { id: "quarter", label: "3 months", days: 90, buckets: 13 },
  { id: "year", label: "Year", days: 365, buckets: 12 },
] as const;
type Period = (typeof periods)[number]["id"];
type TrendPoint = { at: string; value: number };
type FrequencyBucket = { start: Date; end: Date; count: number; label: string };
const dayMs = 86400000;
const shortDate = (at: string | number | Date) => new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export function Progress({ journal, profile, exerciseId, onSelectExercise, onOpenSession, onProfileChange }: {
  journal: Journal;
  profile: Profile;
  exerciseId?: string;
  onSelectExercise: (id: string | undefined) => void;
  onOpenSession: (id: string) => void;
  onProfileChange?: (next: Profile) => void;
}) {
  const [detail, setDetail] = useState<"training" | "volume" | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>("month");
  const unit = profile.unit as Unit;
  const settings = periods.find((p) => p.id === period)!;
  // Calendar days, including today. All cards use the same window.
  // Derive the day on each render so a journal update after midnight advances the window.
  const until = new Date();
  until.setHours(24, 0, 0, 0);
  const since = new Date(until);
  since.setDate(since.getDate() - settings.days);
  const previousSince = new Date(since);
  previousSince.setDate(previousSince.getDate() - settings.days);
  const sessions = useMemo(() => completedSessions(journal).sort((a, b) => Date.parse(b.finishedAt ?? "") - Date.parse(a.finishedAt ?? "")), [journal]);
  const inPeriod = sessions.filter((s) => Date.parse(s.finishedAt ?? "") >= since.getTime() && Date.parse(s.finishedAt ?? "") < until.getTime());
  const previousSessions = sessions.filter((s) => Date.parse(s.finishedAt ?? "") >= previousSince.getTime() && Date.parse(s.finishedAt ?? "") < since.getTime());
  const periodJournal = { ...journal, sessions: inPeriod };
  // Attribute every set to its completed session, including sessions crossing midnight.
  const energy = estimateTrainingEnergy(periodJournal, profile);
  const volume = loadVolume(periodJournal, unit);
  const coverage = workingSetsByMuscle(periodJournal);
  const currentTraining = summarizeTraining(inPeriod);
  const previousTraining = summarizeTraining(previousSessions);

  const logged = useMemo(() => {
    const seen = new Map<string, string>();
    for (const session of sessions)
      for (const entry of session.entries)
        if (entry.sets.some((s) => s.done) && !seen.has(entry.exerciseId))
          seen.set(entry.exerciseId, entry.exerciseName);
    return [...seen.entries()];
  }, [sessions]);
  const selected = logged.some(([id]) => id === exerciseId) ? exerciseId : logged[0]?.[0];
  const rawTrend = selected ? exerciseTrend(journal, selected, unit) : { points: [], basis: "load" as const };
  const trend = { ...rawTrend, points: rawTrend.points.filter((point) => Date.parse(point.at) >= since.getTime() && Date.parse(point.at) < until.getTime()) };
  const coverageEntries = [...coverage.primary.entries()].sort((a, b) => b[1] - a[1]);
  const maxCoverage = Math.max(1, ...coverage.primary.values());
  const frequency = Array.from({ length: settings.buckets }, (_, index) => {
    const start = new Date(since);
    const end = new Date(since);
    start.setDate(start.getDate() + Math.floor(index * settings.days / settings.buckets));
    end.setDate(end.getDate() + Math.floor((index + 1) * settings.days / settings.buckets));
    return {
      start,
      end,
      count: inPeriod.filter((s) => Date.parse(s.finishedAt!) >= start.getTime() && Date.parse(s.finishedAt!) < end.getTime()).length,
      label: settings.id === "week" ? start.toLocaleDateString(undefined, { weekday: "narrow" }) : shortDate(start),
    };
  });

  const panel = (kind: "movement" | "balance" | "history" | "energy" | "training" | "volume") => (      <div className="progress insight-detail">
        {kind === "movement" && <section className="prog-panel prog-movement">
          {logged.length > 0 && <label className="prog-movement-select"><span className="sr-only">Movement to chart</span><select value={selected} onChange={event => onSelectExercise(event.target.value)}>{logged.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select><ChevronDown size={16} aria-hidden="true"/></label>}
          {trend.points.length > 0 ? <TrendChart key={`${selected}-${period}`} points={trend.points} basis={trend.basis} unit={unit}/> : <p className="prog-empty-note">{sessions.length ? "No comparable sets in this period." : "Your trend starts with your first workout."}</p>}
          <details className="prog-definition"><summary>How this is counted<ChevronDown size={14}/></summary><p>{trend.basis === "reps" ? "Most reps in a working set per session." : `Heaviest comparable working set per session in ${weightUnitLabel(unit)}.`} Each point is one recorded session.</p></details>
        </section>}
        {kind === "balance" && <section className="prog-panel prog-coverage">
          {coverageEntries.length ? <ul className="prog-coverage-list">{coverageEntries.map(([muscle, count], index) => <li key={muscle}><div><span>{muscleNames[muscle]}</span><span className="tabular">{count}<small> sets</small></span></div><span className="prog-coverage-track" aria-hidden="true"><i style={{ width:`${count / maxCoverage * 100}%`, "--bar-delay":`${index * 35}ms` } as CSSProperties}/></span></li>)}</ul> : <p className="prog-empty-note">Log a workout to see your training balance.</p>}
          <details className="prog-definition"><summary>About these totals<ChevronDown size={14}/></summary><p>{coverage.method} This shows training exposure, not recovery or readiness.</p></details>
        </section>}
        {kind === "history" && <section className="prog-history">{inPeriod.length ? <ul>{inPeriod.map(session => <li key={session.id}><button onClick={() => onOpenSession(session.id)}><span className="prog-history-date"><strong>{new Date(session.finishedAt!).getDate()}</strong><span>{new Date(session.finishedAt!).toLocaleDateString(undefined, { month:"short" })}</span></span><span className="prog-history-copy"><strong>{session.name}</strong><small>{session.entries.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0)} sets</small></span><ChevronRight size={18}/></button></li>)}</ul> : <p className="prog-empty-note">No workouts in this period.</p>}</section>}
        {kind === "energy" && <EnergyPanel energy={energy} profile={profile} onProfileChange={onProfileChange}/>}
        {kind === "training" && <TrainingInstrument current={currentTraining} previous={previousTraining} buckets={frequency} days={settings.days} previousSince={previousSince} since={since} until={until}/>}
        {kind === "volume" && <section className="prog-panel"><div className="prog-load-value"><strong>{volume.total.toLocaleString(undefined, { maximumFractionDigits:1 })}</strong><span>{weightUnitLabel(unit, volume.total)}</span></div><p>{volume.includedSets} comparable sets{volume.excludedSets ? ` · ${volume.excludedSets} excluded` : ""}</p><p>{volume.convention}</p></section>}
      </div>);
  const latest = trend.points.at(-1);
  // The headline of the panel inside: the movement's last session against the one
  // before it. The same reading the expanded chart gives, so the preview says what
  // opening the card would tell you rather than only that there is a card.
  const trendDelta = trend.points.length > 1 ? trend.points.at(-1)!.value - trend.points.at(-2)!.value : null;
  const lastSession = inPeriod[0];
  const toggle = (id: string) => setExpanded(current => current === id ? null : id);
  return <div className="insight-page">
    <header className="insight-heading"><h1>Progress</h1></header>
    <div className="insight-period" role="group" aria-label="Progress period">{periods.map(p => <button key={p.id} aria-pressed={period === p.id} onClick={() => setPeriod(p.id)}>{p.label}</button>)}</div>
    <div className="insight-layout">
      <div>
        <div className="insight-volume"><button onClick={() => setDetail(volume.includedSets ? "volume" : "training")} aria-label={volume.includedSets ? `${formatLoad(volume.total, unit)} lifted. View calculation` : `${currentTraining.sets} working sets. View training`}><strong>{volume.includedSets ? volume.total.toLocaleString(undefined, { notation:volume.total >= 10000 ? "compact" : "standard", maximumFractionDigits:1 }) : currentTraining.sets}</strong><span className="insight-unit">{volume.includedSets ? weightUnitLabel(unit, volume.total) : "sets"}</span></button><p>{volume.includedSets ? "Lifted" : "Working sets"} · {shortDate(since)} – {shortDate(until.getTime() - 1)}</p></div>
        <button className="insight-stat-row" onClick={() => setDetail("training")} aria-label="Compare training with previous period"><span><strong>{currentTraining.sessions}</strong><span>Workouts</span></span><span><strong>{currentTraining.approximate && "~"}{Math.round(currentTraining.duration / 60000)}</strong><span>Minutes</span></span><span><strong>{currentTraining.days}</strong><span>Days trained</span></span></button>
        <ActivityMonths sessions={journal.sessions} onOpenSession={onOpenSession}/>
      </div>
      <div className="insight-cards">
        <ProgressCard id="movement" title="Movement trend" open={expanded === "movement"} onToggle={() => toggle("movement")} preview={latest ? <><span className="insight-card-head"><strong className="insight-card-number">{formatValue(latest.value, trend.basis, unit)}</strong>{trendDelta !== null && <span className="insight-card-delta" data-direction={trendDelta > 0 ? "up" : trendDelta < 0 ? "down" : "flat"}>{trendDelta > 0 ? <ArrowUpRight size={15}/> : trendDelta < 0 ? <ArrowDownRight size={15}/> : null}{trendDelta === 0 ? "No change" : `${trendDelta > 0 ? "+" : "−"}${formatValue(Math.abs(trendDelta), trend.basis, unit)}`}</span>}</span><span className="insight-card-caption">{logged.find(([id]) => id === selected)?.[1]}</span><Sparkline points={trend.points}/></> : <span className="insight-card-empty">No sets yet</span>}>{panel("movement")}</ProgressCard>
        <ProgressCard id="balance" title="Training balance" open={expanded === "balance"} onToggle={() => toggle("balance")} preview={coverageEntries.length ? <span className="balance-preview">{coverageEntries.slice(0,4).map(([muscle,count]) => <span key={muscle}><span>{muscleNames[muscle]}<b>{count}</b></span><i style={{ width:`${count / maxCoverage * 100}%` }}/></span>)}</span> : <span className="insight-card-empty">No sets yet</span>}>{panel("balance")}</ProgressCard>
        <ProgressCard id="history" title="Workout history" open={expanded === "history"} onToggle={() => toggle("history")} preview={lastSession ? <span className="history-preview">{inPeriod.slice(0, 3).map(session => <span key={session.id} className="history-row"><span className="history-day">{new Date(session.finishedAt!).getDate()}<small>{new Date(session.finishedAt!).toLocaleDateString(undefined, { month:"short" })}</small></span><span className="history-name">{session.name}</span><span className="history-sets">{session.entries.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0)} sets</span></span>)}</span> : <span className="insight-card-empty">No workouts yet</span>}>{panel("history")}</ProgressCard>
        <ProgressCard id="energy" title="Calorie estimate" open={expanded === "energy"} onToggle={() => toggle("energy")} preview={energy.kcal !== null ? <><strong className="insight-card-number">{Math.round(energy.kcal).toLocaleString()}<small>kcal</small></strong><span className="insight-card-caption">From recorded training</span><Bars values={energy.points.map(point => point.kcal)}/></> : <span className="insight-card-empty">{energy.weightKg === null ? "Add body weight" : "No timed workouts"}</span>}>{panel("energy")}</ProgressCard>
      </div>
    </div>
    {detail && <Sheet title={detail === "training" ? "Training" : "Load moved"} onClose={() => setDetail(null)}>{panel(detail)}</Sheet>}
  </div>;
}

function ProgressCard({ id, title, open, onToggle, preview, children }: { id:string; title:string; open:boolean; onToggle:() => void; preview:ReactNode; children:ReactNode }) {
  const reduced = useReducedMotion();
  return <section className="insight-card" data-open={open || undefined}>
    <button className="insight-card-toggle" onClick={onToggle} aria-expanded={open} aria-controls={`progress-${id}`}><span className="insight-card-title">{title}<ChevronDown size={17}/></span><span className="insight-card-preview">{preview}</span></button>
    <AnimatePresence initial={false}>{open && <motion.div id={`progress-${id}`} className="insight-card-expansion" initial={{ height:0, opacity:0 }} animate={{ height:"auto", opacity:1 }} exit={{ height:0, opacity:0 }} transition={{ duration:reduced ? 0 : .22, ease:[.16,1,.3,1] }}><div>{children}</div></motion.div>}</AnimatePresence>
  </section>;
}

/**
 * The collapsed trend.
 *
 * It was a two-pixel line with rounded caps, which at 150 by 30 is a faint squiggle:
 * you could tell something was drawn but not what it said. Columns carry at that size
 * because they are solid, and they are what the rest of this screen is made of — the
 * balance bars, the rest clock, the dot calendar.
 *
 * The floor sits below the lowest session rather than on it. Scaling to the data's own
 * minimum makes the weakest session a zero-height bar and turns a steady run into a
 * cliff; a floor of its own gives every session mass and leaves the differences legible.
 */
function Sparkline({ points }: { points:TrendPoint[] }) {
  return <Bars values={points.map(point => point.value)}/>;
}

/** The preview chart: one column per session, read off a floor of its own. */
function Bars({ values: all }: { values:number[] }) {
  if (all.length < 2) return null;
  const recent = all.slice(-12);
  const values = recent;
  const top = Math.max(...values);
  const low = Math.min(...values);
  const floor = low - Math.max(top - low, Math.max(1, top * .08)) * .5;
  const span = Math.max(top - floor, 1);
  const step = 10;
  return <svg className="insight-sparkline" viewBox={`0 0 ${recent.length * step - 3} 40`} preserveAspectRatio="none" aria-hidden="true">
    {recent.map((value, i) => {
      const height = Math.max(3, (value - floor) / span * 40);
      return <rect key={i} x={i * step} y={40 - height} width={step - 3} height={height}/>;
    })}
  </svg>;
}

function summarizeTraining(sessions: Journal["sessions"]) {
  const durations = sessions.map((session) => activeDuration(session));
  return {
    sessions: sessions.length,
    sets: sessions.reduce((count, session) => count + session.entries.reduce((total, entry) => total + entry.sets.filter((set) => set.done && set.setType === "working").length, 0), 0),
    duration: durations.reduce((sum, value) => sum + value.ms, 0),
    approximate: durations.some((value) => !value.exact),
    days: new Set(sessions.map((session) => new Date(session.finishedAt!).toLocaleDateString())).size,
  };
}

function TrainingInstrument({ current, previous, buckets, days, previousSince, since, until }: {
  current: ReturnType<typeof summarizeTraining>;
  previous: ReturnType<typeof summarizeTraining>;
  buckets: FrequencyBucket[];
  days: number;
  previousSince: Date;
  since: Date;
  until: Date;
}) {
  const hours = current.duration >= 3600000;
  const dateRange = (start: Date, end: Date) => `${shortDate(start)} – ${shortDate(end.getTime() - 1)}`;
  const durationText = (snapshot: typeof current) => `${snapshot.approximate ? "~" : ""}${formatDuration(snapshot.duration)}`;
  return <section className="training-overview" aria-labelledby="frequency-heading">
    <div className="training-overview-body">
      <div className="prog-panel prog-frequency">
        <div className="prog-panel-heading"><h2 id="frequency-heading">Workouts completed</h2></div>
        <div className="prog-frequency-intro">
          <div className="prog-value"><strong>{current.sessions}</strong></div>
          {previous.sessions > 0 && <span className="prog-comparison">{current.sessions > previous.sessions ? <ArrowUpRight size={15} /> : current.sessions < previous.sessions ? <ArrowDownRight size={15} /> : null}{current.sessions === previous.sessions ? "No change" : Math.abs(current.sessions - previous.sessions)} <span>vs previous period</span></span>}
        </div>
        {current.sessions > 0 ? <FrequencyChart buckets={buckets} empty={false} /> : <p className="prog-frequency-empty">No completed sessions in this period. Finish a workout or choose another period.</p>}
      </div>
      <div className="prog-metrics">
        <section className="prog-mini-stat"><strong>{current.sets}</strong><span>Working sets</span></section>
        <section className="prog-mini-stat"><strong title={durationText(current)}>{current.approximate && <small>~</small>}{hours ? (current.duration / 3600000).toFixed(1) : Math.round(current.duration / 60000)}<small>{hours ? " h" : " min"}</small></strong><span>{current.approximate ? "Approx. training time" : "Active training time"}</span></section>
        <section className="prog-mini-stat prog-days-stat"><strong>{current.days}<small>/{days}</small></strong><span>Days trained</span></section>
      </div>
    </div>
    <details className="prog-period-breakdown"><summary>Compare with previous period</summary>
      <table>
        <caption>Period comparison</caption>
        <thead><tr><th scope="col"><span className="sr-only">Metric</span></th><th scope="col">Current<span>{dateRange(since, until)}</span></th><th scope="col">Previous<span>{dateRange(previousSince, since)}</span></th></tr></thead>
        <tbody>
          <tr><th scope="row">Sessions</th><td>{current.sessions}</td><td>{previous.sessions}</td></tr>
          <tr><th scope="row">Working sets</th><td>{current.sets}</td><td>{previous.sets}</td></tr>
          <tr><th scope="row">Training time</th><td>{durationText(current)}</td><td>{durationText(previous)}</td></tr>
          <tr><th scope="row">Days trained</th><td>{current.days}</td><td>{previous.days}</td></tr>
        </tbody>
      </table>
      {(current.approximate || previous.approximate) && <p>~ Time includes sessions with approximate duration.</p>}
    </details>
  </section>;
}

function EnergyPanel({ energy, profile, onProfileChange }: {
  energy: EnergyEstimate;
  profile: Profile;
  onProfileChange?: (next: Profile) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [weight, setWeight] = useState(String(profile.weight));
  const [error, setError] = useState("");
  const errorId = useId();
  const needsWeight = energy.weightKg === null;
  const openWeight = () => { setWeight(String(profile.weight)); setError(""); setEditing(true); };

  return <section className="prog-energy" data-reveal aria-labelledby="energy-heading">
    <div className="prog-energy-heading"><h2 id="energy-heading">Estimated calories<span>.</span></h2></div>
    {energy.kcal !== null ? <div className="prog-energy-body">
      <div className="prog-energy-readout">
        <div className="prog-energy-total"><strong>{Math.round(energy.kcal).toLocaleString()}</strong><span>kcal</span></div>
        <div className="prog-energy-facts"><span><strong>{energy.includedSessions}</strong> timed {energy.includedSessions === 1 ? "session" : "sessions"}</span><span><strong>{formatDuration(energy.durationMs)}</strong> recorded</span></div>
        <p className="prog-energy-basis">Gross calories · includes resting energy</p>
      </div>
    </div> : <div className="prog-energy-setup">
      <p>{needsWeight ? "Add your body weight to estimate calories from completed workouts." : "No eligible timed workouts in this period."}</p>
      {needsWeight && onProfileChange && !editing && <button className="prog-energy-setup-action" onClick={openWeight}>{profile.weight === "" ? "Add body weight" : "Update body weight"}<ArrowUpRight size={17} aria-hidden="true" /></button>}
      {!needsWeight && <span>Finish a workout with the session timer to record an estimate.</span>}
    </div>}
    {!needsWeight && <div className="prog-energy-footer">
      <span>Using {profile.weight} {weightUnitLabel(profile.unit, Number(profile.weight))} body weight</span>
      {onProfileChange && <button onClick={openWeight}>Update weight<ArrowUpRight size={15} aria-hidden="true" /></button>}
    </div>}
    {editing && onProfileChange && <form className="prog-weight-form" onSubmit={(event) => {
      event.preventDefault();
      const value = Number(weight);
      if (!weight.trim() || bodyWeightKg(value, profile.unit) === null) {
        setError(profile.unit === "kg" ? "Enter a body weight between 20 and 400 kg." : "Enter a body weight between 44.1 and 881.8 lb.");
        return;
      }
      onProfileChange({ ...profile, weight: value });
      setEditing(false);
    }}>
      <label><span>Body weight · {weightUnitLabel(profile.unit)}</span><input autoFocus type="number" inputMode="decimal" step="0.1" min={profile.unit === "kg" ? 20 : 44.1} max={profile.unit === "kg" ? 400 : 881.8} value={weight} onChange={(event) => setWeight(event.target.value)} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} placeholder={profile.unit === "kg" ? "70" : "155"} /></label>
      <button type="submit" className="prog-save-weight">Save weight</button><button type="button" className="prog-cancel-weight" onClick={() => setEditing(false)}>Cancel</button>
      {error && <p id={errorId} role="alert">{error}</p>}
    </form>}
    <details className="prog-definition"><summary>How the estimate works<ChevronDown size={14} /></summary>{energy.excludedSessions > 0 && <p>{energy.excludedSessions} {energy.excludedSessions === 1 ? "session excluded" : "sessions excluded"}: incomplete, legacy or unusually long timing.</p>}<p>A rough gross estimate from body weight and recorded training time, including rests. This is not a calorie target. Details and sources are in Library → Training basics.</p></details>
  </section>;
}

function FrequencyChart({ buckets, empty }: { buckets: FrequencyBucket[]; empty: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const maximum = Math.max(4, Math.ceil(Math.max(...buckets.map((bucket) => bucket.count)) / 2) * 2);
  const current = active === null ? undefined : buckets[active];
  return <div className="prog-frequency-chart">
    <div className="prog-chart-inspection" aria-live="polite">{current ? <><strong>{current.count} {current.count === 1 ? "session" : "sessions"}</strong><span>{shortDate(current.start)}{current.end.getTime() - current.start.getTime() > dayMs * 1.1 ? ` – ${shortDate(current.end.getTime() - 1)}` : ""}</span></> : <span>{empty ? "No completed sessions" : "Select a bar to explore"}</span>}</div>
    <div className="prog-bars-wrap">
      <div className="prog-bar-grid" aria-hidden="true"><span>{maximum}</span><span>{Math.round(maximum / 2)}</span><span>0</span></div>
      <div className="prog-bars">{buckets.map((bucket, index) => <button key={bucket.start.toISOString()} className={active === index ? "is-active" : ""} aria-pressed={active === index} aria-label={`${shortDate(bucket.start)}${bucket.end.getTime() - bucket.start.getTime() > dayMs * 1.1 ? ` to ${shortDate(bucket.end.getTime() - 1)}` : ""}: ${bucket.count} ${bucket.count === 1 ? "session" : "sessions"}`} onPointerEnter={() => setActive(index)} onFocus={() => setActive(index)} onClick={() => setActive(index)}><span className="prog-bar-column"><i style={{ height: `${bucket.count / maximum * 100}%`, "--bar-delay": `${index * 28}ms` } as CSSProperties} data-empty={!bucket.count} /></span><span className="prog-bar-label">{buckets.length <= 7 || index === 0 || index === buckets.length - 1 || index % 3 === 0 ? bucket.label : ""}</span></button>)}</div>
    </div>
  </div>;
}

function formatValue(value: number, basis: "load" | "reps", unit: Unit) {
  return basis === "reps" ? `${Math.round(value)} ${Math.round(value) === 1 ? "rep" : "reps"}` : formatLoad(value, unit);
}

function TrendChart({ points, basis, unit }: { points: TrendPoint[]; basis: "load" | "reps"; unit: Unit }) {
  const [selected, setSelected] = useState(points.length - 1);
  const activeIndex = Math.min(selected, points.length - 1);
  const active = points[activeIndex];
  const previous = points[activeIndex - 1];
  const delta = previous ? active.value - previous.value : null;
  const maximum = Math.max(1, Math.ceil(Math.max(...points.map((p) => p.value)) * 1.12));
  const firstAt = Date.parse(points[0].at);
  const span = Date.parse(points[points.length - 1].at) - firstAt;
  const coords = points.map((p) => ({ x: span > 0 ? 14 + (Date.parse(p.at) - firstAt) / span * 292 : 160, y: 136 - p.value / maximum * 116 }));
  const line = coords.map((point) => `${point.x},${point.y}`).join(" ");
  const selectedPoint = coords[activeIndex];
  return <>
    <div className="prog-trend-readout" aria-live="polite"><div><strong>{formatValue(active.value, basis, unit)}</strong><span>{shortDate(active.at)}{activeIndex === points.length - 1 ? " · Latest session" : ""}</span></div>{delta !== null && <span className="prog-trend-delta">{delta > 0 ? <ArrowUpRight size={15} /> : delta < 0 ? <ArrowDownRight size={15} /> : null}{delta === 0 ? "No change" : `${delta > 0 ? "+" : "−"}${formatValue(Math.abs(delta), basis, unit)}`}<small>vs prior session</small></span>}</div>
    <svg className="prog-trend-svg" viewBox="0 0 320 158" role="img" aria-label={`Best working set across ${points.length} ${points.length === 1 ? "session" : "sessions"}. ${points.length === 1 ? formatValue(active.value, basis, unit) : `From ${formatValue(points[0].value, basis, unit)} to ${formatValue(points[points.length - 1].value, basis, unit)}`}.`} onPointerMove={(event) => {
      const bounds = event.currentTarget.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width * 320;
      let nearest = 0;
      for (let index = 1; index < coords.length; index++) if (Math.abs(coords[index].x - x) < Math.abs(coords[nearest].x - x)) nearest = index;
      setSelected(nearest);
    }}>
      {[20, 78, 136].map((y) => <line key={y} className="prog-trend-grid" x1="0" x2="320" y1={y} y2={y} />)}
      <text x="318" y="14" textAnchor="end" className="prog-trend-axis">{Math.round(maximum)} {basis === "reps" ? "reps" : weightUnitLabel(unit, Math.round(maximum))}</text>
      <text x="318" y="151" textAnchor="end" className="prog-trend-axis">0</text>
      {points.length > 1 && <><polygon points={`${coords[0].x},136 ${line} ${coords[coords.length - 1].x},136`} fill="var(--accent)" fillOpacity="0.08" /><polyline className="prog-trend-line" points={line} pathLength="1" /></>}
      <line className="prog-trend-cursor" x1={selectedPoint.x} x2={selectedPoint.x} y1="20" y2="136" />
      {coords.map((point, index) => <circle key={`${points[index].at}-${index}`} className="prog-trend-point" cx={point.x} cy={point.y} r={index === activeIndex ? 4 : 2.5} />)}
      <circle className="prog-trend-halo" cx={selectedPoint.x} cy={selectedPoint.y} r="9" />
    </svg>
    <div className="prog-trend-dates"><span>{shortDate(points[0].at)}</span><span>{points.length > 1 ? shortDate(points[points.length - 1].at) : "One session recorded"}</span></div>
    {points.length > 1 ? <label className="prog-scrubber"><span>Explore sessions</span><input type="range" min="0" max={points.length - 1} value={activeIndex} onChange={(event) => setSelected(Number(event.target.value))} aria-label="Explore recorded sessions" aria-valuetext={`${shortDate(active.at)}, ${formatValue(active.value, basis, unit)}`} /></label> : null}
    <details className="prog-definition prog-data-table"><summary>View all values<ChevronDown size={14} /></summary><table><caption className="sr-only">Best working set per session</caption><thead><tr><th scope="col">Date</th><th scope="col">{basis === "reps" ? "Most reps" : "Heaviest set"}</th></tr></thead><tbody>{points.map((point, index) => <tr key={`${point.at}-${index}`}><th scope="row">{shortDate(point.at)}</th><td>{formatValue(point.value, basis, unit)}</td></tr>)}</tbody></table></details>
  </>;
}

export default Progress;
