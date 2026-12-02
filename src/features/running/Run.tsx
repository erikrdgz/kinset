import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronRight, MapPin, Trash2 } from "lucide-react";
import {
  activeSeconds,
  averagePace,
  buildTrack,
  formatClock,
  formatDistance,
  formatPace,
  runDistance,
  splits,
  trimForSharing,
  type DistanceUnit,
  type RunActivity,
} from "../../domain/running";
import { createRunLog } from "./manualRun";
import { commitRun, deleteRun, loadRuns } from "../../data/runs";
import { RouteMap } from "../../ui/RouteMap";
import "./running.css";

/** Record completed activity without asking runners to keep their phone awake. */
export function Run({ owner, unit }: { owner: string; unit: DistanceUnit }) {
  const [history, setHistory] = useState<RunActivity[]>([]);
  const [viewing, setViewing] = useState<RunActivity | null>(null);
  const [activityType, setActivityType] = useState<RunActivity["type"]>("run");
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let current = true;
    void loadRuns(owner).then(runs => { if (current) setHistory(runs); });
    return () => { current = false; };
  }, [owner]);

  if (viewing) return <RunSummary activity={viewing} unit={unit} onBack={() => setViewing(null)} onDelete={async () => {
    setHistory(await deleteRun(owner, viewing.id)); setViewing(null);
  }}/>;

  return <div className="run-log">
    <header className="editorial-heading"><h1>Run & walk</h1></header>
    <div className="run-log-layout">
      <section className="run-log-entry" aria-label="Log a completed activity">
        <div className="run-log-type" role="group" aria-label="Activity type">{(["run", "walk"] as const).map(type => <button key={type} aria-pressed={activityType === type} onClick={() => { setActivityType(type); setSaved(false); }}>{type === "run" ? "Run" : "Walk"}</button>)}</div>
        {saved ? <div className="run-log-saved"><Check size={32}/><h2>{activityType === "run" ? "Run saved" : "Walk saved"}</h2><button className="quiet" onClick={() => setSaved(false)}>Add another<ArrowRight size={18}/></button></div> : <RunLogForm key={activityType} owner={owner} unit={unit} type={activityType} onSaved={runs => { setHistory(runs); setSaved(true); }}/>}
      </section>
      {history.length > 0 && <section className="run-log-history"><h2>History</h2><ul>{history.map(activity => {
        const metres = runDistance(activity);
        return <li key={activity.id}><button onClick={() => setViewing(activity)}><span><strong>{activity.title}</strong><small>{new Date(activity.startedAt).toLocaleDateString(undefined, { month:"short", day:"numeric" })}</small></span><span><strong>{formatClock(activeSeconds(activity))}</strong>{metres > 0 && <small>{formatDistance(metres, unit)}</small>}</span><ChevronRight size={18}/></button></li>;
      })}</ul></section>}
    </div>
  </div>;
}

/** A completed activity: route, the numbers, splits and what was not captured. */
function RunSummary({
  activity,
  unit,
  onBack,
  onDelete,
}: {
  activity: RunActivity;
  unit: DistanceUnit;
  onBack: () => void;
  onDelete: () => void;
}) {
  const [trim, setTrim] = useState(true);
  const track = buildTrack(activity.samples);
  const metres = runDistance(activity);
  const seconds = activeSeconds(activity);
  const pieces = useMemo(() => splits(activity, unit), [activity, unit]);
  const rejected = Object.values(activity.rejected).reduce((n, v) => n + (v ?? 0), 0);

  return (
    <div className="run-log-summary">
      <button className="quiet back" onClick={onBack}>
        <ArrowLeft size={15} aria-hidden="true" /> All activity
      </button>
      <h1>{activity.title}</h1>
      <p className="muted">
        {new Date(activity.startedAt).toLocaleDateString(undefined, {
          weekday: "long",
          month: "long",
          day: "numeric",
        })}
      </p>

      <dl className="run-log-stats">
        <div><dt>Time</dt><dd>{formatClock(seconds)}</dd></div>
        {metres > 0 && <><div><dt>Distance</dt><dd>{formatDistance(metres, unit)}</dd></div><div><dt>Avg pace</dt><dd>{formatPace(averagePace(metres, seconds, unit), unit)}</dd></div></>}
      </dl>

      {activity.source === "gps" && (
        <>
          <div className="running-route-heading"><span><MapPin size={14} aria-hidden="true" /> Your route</span><small>{trim ? "ENDS HIDDEN" : "FULL ROUTE"}</small></div>
          <RouteMap
            samples={
              trim ? trimForSharing(activity.samples, 150) : activity.samples
            }
            className="run-summary-map"
          />
          <label className="run-trim">
            <input
              type="checkbox"
              checked={trim}
              onChange={(e) => setTrim(e.target.checked)}
            />
            <span>
              Hide the area around my start and finish
              <small>
                Hides points within 150 m of either end, including return passes. This reduces location exposure; it does not make your route anonymous.
              </small>
            </span>
          </label>

          {activity.foregroundOnly && (
            <p className="fine">
              Recorded in the browser with Kinset on screen. If the app was backgrounded
              at any point, that stretch may be missing.
            </p>
          )}
          {rejected > 0 && (
            <p className="fine">
              {rejected} position{rejected === 1 ? "" : "s"} were discarded as too
              inaccurate or physically impossible, so they do not contribute to the
              distance.
            </p>
          )}
          {track.gaps.length > 0 && (
            <p className="fine">
              {track.gaps.length} break{track.gaps.length === 1 ? "" : "s"} in
              reception. The distance covered during a break is not included above.
            </p>
          )}
        </>
      )}

      {pieces.length > 0 && (
        <section>
          <h2>Splits</h2>
          <table className="splits-table">
            <caption className="sr-only">
              Pace per {unit === "km" ? "kilometre" : "mile"}
            </caption>
            <thead>
              <tr>
                <th scope="col">{unit === "km" ? "Km" : "Mi"}</th>
                <th scope="col">Time</th>
                <th scope="col">Pace</th>
              </tr>
            </thead>
            <tbody>
              {pieces.map((split) => (
                <tr key={split.index}>
                  <th scope="row" className="tabular">
                    {split.index}
                    {split.partial && <span className="muted"> (part)</span>}
                  </th>
                  <td className="tabular">{formatClock(split.seconds)}</td>
                  <td className="tabular">
                    {formatPace(split.paceSecondsPerUnit, unit)}
                    {split.spansGap && (
                      <abbr title="Reception was lost during this split, so its pace is unreliable">
                        {" "}
                        †
                      </abbr>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <button className="quiet danger" onClick={onDelete}>
        <Trash2 size={16} aria-hidden="true" />
        Delete {activity.type}
      </button>
    </div>
  );
}

function RunLogForm({ owner, unit, type, onSaved }: { owner:string; unit:DistanceUnit; type:RunActivity["type"]; onSaved:(runs:RunActivity[]) => void }) {
  const [minutes, setMinutes] = useState("");
  const [distance, setDistance] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const retry = useRef<RunActivity | null>(null);
  return <form className="run-log-form" onSubmit={async event => {
    event.preventDefault();
    if (pending.current) return;
    try {
      const activity = createRunLog(type, minutes, distance, unit);
      // Reuse the ID if a storage write succeeded before a later step failed.
      if (retry.current) activity.id = retry.current.id;
      retry.current = activity;
      pending.current = true; setSaving(true); setError("");
      const runs = await commitRun(owner, activity);
      onSaved(runs);
    } catch (failure) {
      setError(failure instanceof RangeError ? failure.message : "Could not save. Try again.");
    } finally { pending.current = false; setSaving(false); }
  }}>
    <div className="run-log-duration">
      <img src={`${import.meta.env.BASE_URL}images/editorial/running.jpg`} alt=""/>
      <label><span>Time</span><span className="run-log-time-value"><input className="run-log-value" aria-label="Time in minutes" type="text" inputMode="decimal" placeholder="0" value={minutes} onChange={event => { setMinutes(event.target.value.replace(/^0+(?=\d)/, "")); setError(""); }} autoComplete="off" maxLength={6}/><span>min</span></span></label>
    </div>
    <label className="run-log-distance"><span>Distance <small>optional</small></span><span><input aria-label={`Distance in ${unit} (optional)`} type="text" inputMode="decimal" value={distance} onChange={event => { setDistance(event.target.value); setError(""); }} placeholder="—" autoComplete="off" maxLength={8}/><span>{unit}</span></span></label>
    {error && <p className="session-error" role="alert">{error}</p>}
    <button className="home-start" disabled={saving}>{saving ? "Saving…" : `Save ${type}`}<Check size={22}/></button>
  </form>;
}

export default Run;
