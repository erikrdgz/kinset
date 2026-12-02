import { legacyStarterPlan, useRecommendedPlan, coverageNote, TRAINING_SOURCE } from "./features/training/recommendation";
import { ProgramPicker } from "./features/training/ProgramPicker";
import { PlanOrigin } from "./features/training/ProgramPreview";
import { Select } from "./Select";
import { workoutPhoto } from "./features/training/exercisePhoto";
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, ChevronRight } from "lucide-react";
import { strengthExercises, type Journal } from "./domain";
import {
  newPlan,
  defaultEntry,
  planSchema,
  type WorkoutPlan,
  type PlanDay,
  targetReps,
} from "./plans";

// The editor uses the same catalog as workout generation and the movement library.
const exercises = strengthExercises.map((exercise) => ({
  id: exercise.id,
  name: exercise.name,
  muscle: exercise.browseGroup,
  equipment: exercise.browseEquipment,
  kind: exercise.measurement.kind,
}));
export default function Plans({
  data,
  update,
  onPreview,
  onStart,
}: {
  data: Journal;
  update: (next: Journal) => void;
  onPreview: (id: string) => void;
  onStart: (plan: WorkoutPlan, day: PlanDay) => void;
}) {
  const [findingPlan, setFindingPlan] = useState(false);
  const [dayIndex, setDayIndex] = useState(0),
    [query, setQuery] = useState(""),
    [equipment, setEquipment] = useState("All"),
    [error, setError] = useState(""),
    [deleting, setDeleting] = useState<string | null>(null);
  const draft = data.planDraft,
    plans = data.plans || [];
  const begin = (plan: WorkoutPlan) => {
    update({ ...data, planDraft: structuredClone(plan) });
    setDayIndex(0);
    setError("");
    setQuery("");
  };
  const change = (plan: WorkoutPlan) => {
    update({ ...data, planDraft: { ...plan, ...(plan.origin ? { origin: { ...plan.origin, edited: true } } : {}) } });
    setError("");
  };
  const day = draft?.days[Math.min(dayIndex, draft.days.length - 1)];
  const changeDay = (next: PlanDay) =>
    change({
      ...draft!,
      days: draft!.days.map((d) => (d.id === next.id ? next : d)),
    });
  function save() {
    const result = planSchema.safeParse(draft);
    if (!result.success) {
      const issue = result.error.issues[0];
      const index =
        typeof issue.path[1] === "number" ? issue.path[1] : undefined;
      if (index !== undefined) setDayIndex(index);
      setError(
        (index !== undefined
          ? `${draft?.days[index]?.name || `Day ${index + 1}`}: `
          : "") + issue.message,
      );
      return;
    }
    const exists = plans.some((p) => p.id === result.data.id);
    update({
      ...data,
      plans: exists
        ? plans.map((p) => (p.id === result.data.id ? result.data : p))
        : [...plans, result.data],
      planDraft: null,
      activePlanId: exists ? data.activePlanId : result.data.id,
    });
    setError("");
  }
  if (draft && day)
    return (
      <section className="plan-builder">
        <div className="page-heading">
          <div>
            <h1>Build your plan.</h1>
          </div>
        </div>
        <label className="plan-label">
          Plan name
          <input
            maxLength={60}
            value={draft.name}
            placeholder="e.g. Three-day strength"
            onChange={(e) => change({ ...draft, name: e.target.value })}
          />
        </label>
        <div className="plan-days" role="group" aria-label="Workout days">
          {draft.days.map((d, i) => (
            <button
              key={d.id}
              className={d.id === day.id ? "selected" : ""}
              aria-pressed={d.id === day.id}
              onClick={() => setDayIndex(i)}
            >
              {d.name || `Day ${i + 1}`}
            </button>
          ))}
          <button
            disabled={draft.days.length >= 7}
            onClick={() => {
              change({
                ...draft,
                days: [
                  ...draft.days,
                  {
                    id: crypto.randomUUID(),
                    name: `Day ${draft.days.length + 1}`,
                    entries: [],
                  },
                ],
              });
              setDayIndex(draft.days.length);
            }}
          >
            <Plus size={16} /> Add day
          </button>
        </div>
        <div className="plan-day-heading">
          <label className="plan-label">
            Day name
            <input
              maxLength={50}
              value={day.name}
              onChange={(e) => changeDay({ ...day, name: e.target.value })}
            />
          </label>
          <button
            className="text-button"
            disabled={draft.days.length === 1}
            onClick={() => {
              change({
                ...draft,
                days: draft.days.filter((d) => d.id !== day.id),
              });
              setDayIndex(0);
            }}
          >
            Remove day
          </button>
        </div>
        <div className="plan-day-order">
          <span>
            Day {draft.days.indexOf(day) + 1} of {draft.days.length}
          </span>
          {[-1, 1].map((direction) => (
            <button
              key={direction}
              className="text-button"
              disabled={
                draft.days.indexOf(day) + direction < 0 ||
                draft.days.indexOf(day) + direction >= draft.days.length
              }
              onClick={() => {
                const days = [...draft.days],
                  i = days.indexOf(day);
                [days[i], days[i + direction]] = [days[i + direction], days[i]];
                change({ ...draft, days });
                setDayIndex(i + direction);
              }}
            >
              {direction === -1 ? "Move day earlier" : "Move day later"}
            </button>
          ))}
        </div>
        {!day.entries.length && (
          <p className="plan-empty">
            Add your first exercise from the library below.
          </p>
        )}
        <ol className="plan-exercises">
          {day.entries.map((entry, i) => {
            const exercise = exercises.find((e) => e.id === entry.exerciseId)!;
            return (
              <li key={entry.exerciseId}>
                <div className="plan-exercise-heading">
                  <div>
                    <span className="eyebrow">
                      {String(i + 1).padStart(2, "0")} / {exercise.muscle}
                    </span>
                    <h3>{exercise.name}</h3>
                  </div>
                  <button
                    className="text-button"
                    onClick={() => onPreview(exercise.id)}
                  >
                    Movement guide
                  </button>
                </div>
                <div className="plan-prescription">
                  {(
                    [
                      ["sets", "Sets"],
                      ["repsMin", "Min reps"],
                      ["repsMax", "Max reps"],
                    ] as const
                  ).map(([field, label]) => (
                    <label key={field}>
                      {label}
                      <input
                        aria-label={`${exercise.name} ${label}`}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={field === "sets" ? 10 : undefined}
                        value={entry[field] || ""}
                        onChange={(e) =>
                          changeDay({
                            ...day,
                            entries: day.entries.map((x, j) =>
                              j === i
                                ? { ...x, [field]: Number(e.target.value) }
                                : x,
                            ),
                          })
                        }
                      />
                    </label>
                  ))}
                  <div className="plan-reorder">
                    <button
                      aria-label={`Move ${exercise.name} up`}
                      disabled={i === 0}
                      onClick={() => {
                        const entries = [...day.entries];
                        [entries[i - 1], entries[i]] = [
                          entries[i],
                          entries[i - 1],
                        ];
                        changeDay({ ...day, entries });
                      }}
                    >
                      <ArrowUp size={18} />
                    </button>
                    <button
                      aria-label={`Move ${exercise.name} down`}
                      disabled={i === day.entries.length - 1}
                      onClick={() => {
                        const entries = [...day.entries];
                        [entries[i + 1], entries[i]] = [
                          entries[i],
                          entries[i + 1],
                        ];
                        changeDay({ ...day, entries });
                      }}
                    >
                      <ArrowDown size={18} />
                    </button>
                    <button
                      aria-label={`Remove ${exercise.name}`}
                      onClick={() =>
                        changeDay({
                          ...day,
                          entries: day.entries.filter((_, j) => j !== i),
                        })
                      }
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        <section className="plan-picker">
          <h2>Add exercises</h2>
          <div className="plan-search">
            <label className="plan-label">
              Search
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by name or muscle"
              />
            </label>
            <label className="plan-label">
              Equipment
              <Select
                label="Equipment"
                value={equipment}
                onValueChange={setEquipment}
                options={["All", "Bodyweight", "Dumbbells", "Full gym"]}
              />
            </label>
          </div>
          <div className="plan-picker-list">
            {exercises
              .filter(
                (e) =>
                  e.kind === "reps" && (equipment === "All" || e.equipment === equipment) &&
                  `${e.name} ${e.muscle}`
                    .toLowerCase()
                    .includes(query.toLowerCase()),
              )
              .map((e) => {
                const added = day.entries.some((x) => x.exerciseId === e.id);
                return (
                  <div key={e.id}>
                    <button
                      className="plan-pick-name"
                      onClick={() => onPreview(e.id)}
                    >
                      <strong>{e.name}</strong>
                      <small>
                        {e.muscle} · {e.equipment} · View guide
                      </small>
                    </button>
                    <button
                      className="text-button"
                      aria-label={`Add ${e.name}`}
                      disabled={added || day.entries.length >= 20}
                      onClick={() =>
                        changeDay({
                          ...day,
                          entries: [...day.entries, defaultEntry(e.id)],
                        })
                      }
                    >
                      {added ? "Added" : "+ Add"}
                    </button>
                  </div>
                );
              })}
          </div>
          <p className="fine">{day.entries.length}/20 exercises in this day</p>
        </section>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="plan-save">
          <button className="primary" onClick={save}>
            {plans.some(p => p.id === draft.id) ? "Save changes" : "Save and use plan"}
          </button>
          <button
            className="text-button"
            onClick={() => {
              update({ ...data, planDraft: null });
              setError("");
            }}
          >
            Discard draft
          </button>
        </div>
      </section>
    );
  return (
    <section className="plan-collection">
      {findingPlan && <ProgramPicker profile={data.profile!} onClose={() => setFindingPlan(false)} onUse={plan => {
        update(useRecommendedPlan(data, plan));
        setFindingPlan(false);
      }}/> }
      <div className="plan-actions">
        <button className={plans.length ? "secondary" : "primary"} onClick={() => begin(newPlan())}>
          <Plus size={18} /> Create plan
        </button>
        <button
          className="secondary"
          onClick={() => setFindingPlan(true)}
        >
          Find a plan
        </button>
      </div>
      {data.active && (
        <p className="fine">
          Workout in progress. Plan edits apply next time.
        </p>
      )}
      {!data.activePlanId && data.profile?.trainingMode !== "custom" && <article className="saved-plan" data-active>
        <div className="saved-plan-heading">
          <div>
            <h2>{legacyStarterPlan(data.profile!).plan.name}</h2>
            <p>
              {data.profile!.days} sessions per week · {data.profile!.equipment}
            </p>
          </div>
          <span className="plan-active">In use</span>
        </div>
      </article>}
      {[...plans].sort((a, b) => Number(b.id === data.activePlanId) - Number(a.id === data.activePlanId)).map((plan) => (
        <article className="saved-plan" key={plan.id} data-active={data.activePlanId === plan.id || undefined}>
          <div className="saved-plan-heading">
            <div>

              <h2>{plan.name}</h2>
              <p>
                {plan.days.length} workout{" "}
                {plan.days.length === 1 ? "day" : "days"}
              </p>
            </div>
            {data.activePlanId === plan.id ? <span className="plan-active">In use</span> : <button
              className="secondary"
              onClick={() => update({ ...data, activePlanId: plan.id })}
            >Use plan</button>}
          </div>
          <div className="saved-plan-days">
            {plan.days.map((day, i) => (
              <div key={day.id}>
                {/* The plan page is where tomorrow gets chosen, and it was choosing
                    between lines of text. The same photograph the hero uses carries
                    the day here, at the size a list can hold. */}
                <img className="plan-day-photo" src={workoutPhoto(day.name)} alt="" loading="lazy"/>
                <div>
                  <strong>{day.name}</strong>
                  <small>
                    {day.entries.length} {day.entries.length === 1 ? "exercise" : "exercises"} ·{" "}
                    {day.entries.reduce((n, e) => n + e.sets, 0)} sets
                    {data.activePlanId === plan.id && (data.planProgress?.[plan.id] || 0) % plan.days.length ===
                    i
                      ? " · Up next"
                      : ""}
                  </small>
                  <details>
                    <summary>View exercises</summary>
                    {day.entries.map((e) => (
                      <p key={e.exerciseId}>
                        {exercises.find((x) => x.id === e.exerciseId)?.name} ·{" "}
                        {e.sets} × {targetReps(e)}
                      </p>
                    ))}
                  </details>
                </div>
                <button
                  className="text-button"
                  disabled={!!data.active}
                  aria-label={`Start ${plan.name} ${day.name}`}
                  onClick={() => onStart(plan, day)}
                >
                  Start <ChevronRight size={16} />
                </button>
              </div>
            ))}
          </div>
          <PlanOrigin plan={plan}/>
          {coverageNote(plan.days.flatMap(d => d.entries)) && <details className="plan-balance"><summary>Check weekly balance</summary><p>{coverageNote(plan.days.flatMap(d => d.entries))}</p><a href={TRAINING_SOURCE} target="_blank" rel="noreferrer">Training guidance</a></details>}
          <div className="plan-card-actions">
            <button className="text-button" onClick={() => begin(plan)}>
              Edit plan
            </button>
            <button
              className="text-button"
              onClick={() =>
                begin({
                  ...structuredClone(plan),
                  id: crypto.randomUUID(),
                  name: `${plan.name.slice(0, 53)} (copy)`,
                  days: plan.days.map((d) => ({
                    ...d,
                    id: crypto.randomUUID(),
                  })),
                })
              }
            >
              Duplicate
            </button>
            <button
              className="text-button"
              onClick={() => setDeleting(plan.id)}
            >
              Delete
            </button>
          </div>
          {deleting === plan.id && (
            <div
              className="plan-delete"
              role="group"
              aria-label="Confirm plan deletion"
            >
              <p>Delete this plan? Completed workouts stay in your history.</p>
              <button
                className="secondary"
                onClick={() => {
                  update({
                    ...data,
                    plans: plans.filter((p) => p.id !== plan.id),
                    activePlanId:
                      data.activePlanId === plan.id ? null : data.activePlanId,
                  });
                  setDeleting(null);
                }}
              >
                Delete plan
              </button>
              <button className="text-button" onClick={() => setDeleting(null)}>
                Keep plan
              </button>
            </div>
          )}
        </article>
      ))}
      {!plans.length && (
        <p className="plan-empty">
          Save a routine here, or add exercises during a workout.
        </p>
      )}
    </section>
  );
}
