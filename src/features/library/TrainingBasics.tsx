import { Sheet } from "../../ui/Sheet";
import { ENERGY_METHOD } from "../../domain/energy";
import { TRAINING_SOURCE } from "../training/recommendation";
import { publishedPrograms, NIPPARD_MINIMALIST } from "../training/programCatalog";

export function TrainingBasics({ onClose }: { onClose: () => void }) {
  return <Sheet title="Training basics" onClose={onClose}>
    <article className="training-basics">
      <section><h2>Choose a program, then repeat it</h2><p>Find a plan in Plan matches your equipment, available days, experience and goal. Gym plans adapt Jeff Nippard's public minimalist routine into two full-body days, a three-day full-body/upper/lower split, or four upper/lower days. Starting lifters use two working sets. Regular lifters building muscle use three on the main movements. Strength-focused experienced lifters get heavier targets on bench and leg press.</p><p>Each saved plan keeps its sources, adaptations, schedule and progression in Plan details. Dumbbell and equipment-free foundations are Kinset-authored. Muscle building and recomposition use the same lifting foundation.</p></section>
      <section><h2>Progress, one set at a time</h2><p>Start with a load you can move with controlled form. When every set reaches the top of its rep range, try the smallest available weight increase. Last-time numbers are shown beside your inputs; the slide confirms what you actually did.</p></section>
      <section><h2>A week that can move with you</h2><p>Finished workouts advance your routine. Miss a day or train on a different day: the next session stays in order. Give the same muscles recovery time between sessions. Kinset tracks what you logged; it does not infer recovery from a calendar.</p></section>
      <section><h2>Train the whole body</h2><p>Weekly balance prompts flag missing upper-body, lower-body, or back exercises after you log multiple workouts. These are observations about your log, not a diagnosis of your training. Bodyweight-only templates lack a loaded pull; dumbbells or gym access fill that gap.</p></section>
      <section><h2>Understanding calorie estimates</h2><p>The optional estimate uses MET × body weight in kilograms × recorded hours: 3.5 MET for general resistance training and 3.0 MET for bodyweight-only sessions. Explicit pauses are excluded; normal rest between sets stays in the session time. Only finished sessions with complete recorded timing up to six hours are included.</p><p>This estimates gross energy, including resting energy, rather than precise personal expenditure. Historical estimates recalculate when your body weight changes. The reference covers adults aged 19–59; no calorie target is implied.</p><a href={ENERGY_METHOD.source} target="_blank" rel="noreferrer">2024 Compendium of Physical Activities</a></section>
      <section><h2>Program library</h2><p>These links open the publisher's complete program. Use Find a plan to see which fit your preferences, or Create plan to enter one you already follow.</p><a href={NIPPARD_MINIMALIST.url} target="_blank" rel="noreferrer">Jeff Nippard · Public minimalist routine</a>
        {publishedPrograms.map(program => <div key={program.id} className="library-program"><h3>{program.name}</h3><p>{program.author} · {program.days.join(" / ")} days a week</p><a href={program.url} target="_blank" rel="noreferrer">View {program.access.toLowerCase()} program ↗</a></div>)}
      </section>
      <section><h2>Training principles</h2><p>ACSM's 2026 guidance emphasizes consistent resistance training, major muscle groups at least twice weekly, heavier loading for strength and sufficient weekly volume for muscle growth.</p><a href={TRAINING_SOURCE} target="_blank" rel="noreferrer">ACSM resistance training guidance</a></section>

    </article>
  </Sheet>;
}
