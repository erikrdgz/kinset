import { findExercise } from "../../domain/exercises";
import { targetReps, type WorkoutPlan } from "../../plans";
import type { PublishedProgramMatch } from "./programCatalog";
import type { Recommendation } from "./recommendation";

export function PlanOrigin({ plan }: { plan: WorkoutPlan }) {
  const origin = plan.origin;
  if (!origin) return null;
  return <details className="program-details">
    <summary>Plan details{origin.edited ? " · customized" : ""}</summary>
    <div>
      <h3>Schedule</h3><p>{origin.daysPerWeek} days a week. {origin.schedule}</p>
      <h3>How to progress</h3><p>{origin.progression}</p><p>{origin.effort}</p>
      <h3>{origin.kind === "adapted" ? "Source & adaptations" : "Training basis"}</h3>
      {origin.sources.map(source => <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.author} · {source.title} ↗</a>)}
      <ul>{origin.changes.map(change => <li key={change}>{change}</li>)}</ul>
      {origin.edited && <p>You have customized this plan. The source notes describe its starting template.</p>}
    </div>
  </details>;
}

export function PublishedPrograms({ programs }: { programs: PublishedProgramMatch[] }) {
  if (!programs.length) return null;
  return <details className="program-details published-programs">
    <summary>Published programs for you</summary>
    <div>{programs.slice(0, 3).map(program => <article key={program.id}>
      <h3>{program.name}</h3>
      <p>{program.author}</p>
      <p>{program.reason}</p>
      {program.requirement && <p>{program.requirement}</p>}
      <a href={program.url} target="_blank" rel="noreferrer">View {program.access.toLowerCase()} program ↗</a>
    </article>)}</div>
  </details>;
}

export function ProgramPreview({ recommendation }: { recommendation: Recommendation }) {
  const { plan, reason, published } = recommendation;
  return <div className="program-preview">
    <header>
      <h2>{plan.name}</h2>
      <p className="program-byline">{plan.origin?.kind === "adapted" ? `Kinset adaptation · ${plan.origin.sources[0].author}` : "By Kinset"}</p>
      <p>{reason}</p>
    </header>
    <div className="program-days">{plan.days.map(day => <details key={day.id}>
      <summary><strong>{day.name}</strong><span>{day.entries.length} exercises</span></summary>
      <ul>{day.entries.map(entry => <li key={entry.exerciseId}><span>{findExercise(entry.exerciseId)?.name}</span><b>{entry.sets} × {targetReps(entry)}{findExercise(entry.exerciseId)?.measurement.perSide ? " / side" : ""}</b></li>)}</ul>
    </details>)}</div>
    <PlanOrigin plan={plan}/>
    <PublishedPrograms programs={published}/>
  </div>;
}
