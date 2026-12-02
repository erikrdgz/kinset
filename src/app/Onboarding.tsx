import { useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronLeft, RefreshCw } from "lucide-react";
import { Select } from "../Select";
import { experienceLevels, profileSchema, convertLoad, weightUnitLabel, type Profile } from "../domain";
import { Brand } from "../ui/Brand";
import { Hero, Question } from "./Question";
import type { WorkoutPlan } from "../plans";
import { recommendPlan } from "../features/training/recommendation";
import { ProgramPreview } from "../features/training/ProgramPreview";

export const defaultProfile: Profile = {
  name: "Alex", goal: "Build consistency", days: 3, equipment: "Dumbbells",
  experience: "Getting back into it", unit: "lb", weight: "", height: "",
};

/** The guided sequence. Each screen asks one thing; the chrome around them never moves. */
const steps = ["name", "weight", "bodyFat", "preferences", "plan"] as const;
type Step = (typeof steps)[number];

/** Number fields accept a typed string so a half-entered value is not rejected mid-keystroke. */
type Draft = { weight: string; bodyFat: string };

/** Letters, digits and single spaces. Accented letters count; punctuation does not. */
const namePattern = /^[\p{L}\p{N}][\p{L}\p{N} ]*$/u;

/**
 * Worded answers for people who do not know their percentage. The midpoints are
 * placeholders so a pick still stores a number — they are not a measurement method.
 */
const bodyFatPicks = [
  { label: "Slim", percent: 12 },
  { label: "Average", percent: 20 },
  { label: "Chubby", percent: 28 },
  { label: "Fat", percent: 35 },
] as const;

export function Onboarding({ initial, entryName, onSave, onBack }: {
  initial?: Profile; entryName?: string; onSave: (profile: Profile, plan?: WorkoutPlan) => void; onBack: () => void;
}) {
  const [p, setP] = useState<Profile>(initial || {
    ...defaultProfile, name: entryName || "", equipment: "Full gym",
    goal: "Build muscle", experience: "New to lifting", trainingMode: "guided",
  });
  const [draft, setDraft] = useState<Draft>({
    weight: initial?.weight === "" || initial?.weight === undefined ? "" : String(initial.weight),
    bodyFat: initial?.bodyFat === "" || initial?.bodyFat === undefined ? "" : String(initial.bodyFat),
  });
  // The direction the next screen should travel, so Back reverses the slide.
  const [[index, direction], setIndex] = useState<[number, number]>([0, 1]);
  const [variant, setVariant] = useState(0);
  const [pick, setPick] = useState<string | null>(null);
  const [error, setError] = useState("");
  const reduce = useReducedMotion();
  const liveRegion = useRef<HTMLParagraphElement>(null);
  /**
   * Variants rather than inline objects: an exiting child keeps the props it last
   * rendered with, so an inline `exit` would use the direction that brought the
   * screen in. AnimatePresence's own `custom` reaches the variant instead.
   */
  const slide = {
    enter: (d: number) => reduce ? { opacity: 0 } : { opacity: 0, x: d * 32 },
    center: reduce ? { opacity: 1 } : { opacity: 1, x: 0 },
    exit: (d: number) => reduce ? { opacity: 0 } : { opacity: 0, x: d * -32 },
  };

  const field = <K extends keyof Profile>(key: K, value: Profile[K]) => setP(current => ({ ...current, [key]: value }));
  const custom = p.trainingMode === "custom";
  // Custom training never reaches the plan screen; there is no plan to show. And the
  // name was already asked at entry — that screen is what opened this profile — so
  // asking again here was the same question twice in two different designs.
  const named = Boolean(entryName?.trim());
  const sequence: Step[] = (custom ? steps.filter(step => step !== "plan") : [...steps])
    .filter(step => step !== "name" || !named);
  const step = sequence[Math.min(index, sequence.length - 1)];
  const recommendation = recommendPlan(p, variant);
  const unitLabel = weightUnitLabel(p.unit, 0);

  const go = (next: number) => {
    setError("");
    if (next < 0) { onBack(); return; }
    if (next >= sequence.length) return;
    setIndex([next, next > index ? 1 : -1]);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  /** Validate only the field this screen owns; later screens have not been answered yet. */
  function commit(): boolean {
    if (step === "name") {
      const name = p.name.trim();
      if (!name) { setError("Enter a name so your journal has one."); return false; }
      if (!namePattern.test(name)) { setError("Use letters and numbers only."); return false; }
      field("name", name);
      return true;
    }
    if (step === "weight") {
      const weight = Number(draft.weight);
      if (!draft.weight.trim() || !Number.isFinite(weight) || weight <= 0 || weight > 1500) { setError(`Enter a body weight in ${unitLabel}.`); return false; }
      field("weight", weight);
      return true;
    }
    if (step === "bodyFat") {
      const bodyFat = Number(draft.bodyFat);
      if (!draft.bodyFat.trim() || !Number.isFinite(bodyFat) || bodyFat < 3 || bodyFat > 70) { setError("Enter a body-fat percentage between 3 and 70."); return false; }
      field("bodyFat", bodyFat);
      return true;
    }
    return true;
  }

  function finish() {
    const result = profileSchema.safeParse({ ...p, name: p.name.trim() || "You" });
    if (!result.success) { setError(result.error.issues[0].message); return; }
    onSave(result.data, initial || custom ? undefined : { ...recommendation.plan, id: crypto.randomUUID() });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!commit()) return;
    if (initial) { finish(); return; }
    if (index === sequence.length - 1) { finish(); return; }
    go(index + 1);
  }

  const regenerate = () => {
    const next = variant + 1;
    setVariant(next);
    const name = recommendPlan(p, next).plan.name;
    if (liveRegion.current) liveRegion.current.textContent = `Showing ${name}.`;
  };

  // Editing from Settings keeps one screen: the answers already exist and a five-step
  // walk to change a single dropdown would be worse than the form it replaced.
  if (initial) return <main className="setup">
    <header className="setup-top"><BackButton onClick={onBack}/><Brand/></header>
    <div className="setup-layout setup-layout-single">
      <form className="setup-form" onSubmit={submit}>
        <h2>Training preferences</h2>
        <NameField value={p.name} onChange={value => field("name", value)}/>
        <BodyFields p={p} draft={draft} setDraft={setDraft} setP={setP} unitLabel={unitLabel}/>
        <Preferences p={p} field={field} showMode={false}/>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary setup-submit">Save preferences</button>
      </form>
    </div>
  </main>;

  return <main className="setup" data-step={step}>
    <header className="setup-top"><Brand/></header>
    <ol className="setup-progress" aria-label={`Step ${index + 1} of ${sequence.length}`}>
      {sequence.map((name, i) => <li key={name} data-done={i < index || undefined} data-current={i === index || undefined}/>)}
    </ol>
    <form className="setup-stage" onSubmit={submit}>
      <div className="setup-slide-area">
      <AnimatePresence mode="wait" initial={false} custom={direction}>
        <motion.div
          key={step}
          className="setup-slide"
          data-step={step}
          custom={direction}
          variants={slide}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ duration: reduce ? 0.12 : 0.28, ease: [0.22, 1, 0.36, 1] }}
        >
          {step === "name" && <Question title="What's your name?">
            <Hero label="Name" kind="text" value={p.name} onChange={value => field("name", value)} maxLength={40} autoFocus/>
          </Question>}

          {step === "weight" && <Question title="How much do you weigh?">
            <Hero label="Body weight" kind="number" value={draft.weight} onChange={weight => setDraft(current => ({ ...current, weight }))} autoFocus/>
            <div className="hero-choice" role="group" aria-label="Weight units">
              {(["lb", "kg"] as const).map(unit => <button type="button" key={unit} aria-pressed={p.unit === unit} onClick={() => {
                setP(current => ({ ...current, unit }));
                setDraft(current => current.weight.trim() && Number.isFinite(Number(current.weight))
                  ? { ...current, weight: String(Math.round(convertLoad(Number(current.weight), p.unit, unit) * 10) / 10) }
                  : current);
              }}>{unit === "lb" ? "lbs" : unit}</button>)}
            </div>
          </Question>}

          {step === "bodyFat" && <Question title="Body fat percentage" foot={
            <div className="hero-picks">
              <p id="pick-label">Don't know?</p>
              <div role="group" aria-labelledby="pick-label">{bodyFatPicks.map(option => <button
                type="button" key={option.label} aria-pressed={pick === option.label}
                onClick={() => { setPick(option.label); setDraft(current => ({ ...current, bodyFat: String(option.percent) })); setError(""); }}
              >{option.label}</button>)}</div>
            </div>
          }>
            <Hero
              label="Body fat" kind="number" suffix="%" autoFocus
              value={draft.bodyFat}
              onChange={bodyFat => { setPick(null); setDraft(current => ({ ...current, bodyFat })); }}
              takeover={pick}
              onDismissTakeover={() => setPick(null)}
            />
          </Question>}

          {step === "preferences" && <Question title="How do you want to train?">
            <Preferences p={p} field={field} showMode/>
          </Question>}

          {step === "plan" && <div className="setup-plan-step">
            <ProgramPreview recommendation={recommendation}/>
            {recommendation.variantCount > 1 && <button type="button" className="secondary setup-regenerate" onClick={regenerate}><RefreshCw size={17} aria-hidden="true"/>Show me another plan</button>}
            <p className="setup-live" aria-live="polite" ref={liveRegion}/>
          </div>}
        </motion.div>
      </AnimatePresence>
      </div>

      <footer className="setup-actions">
        {error && <p role="alert" className="error">{error}</p>}
        <div className="setup-nav">
          <button type="button" className="setup-back" onClick={() => go(index - 1)}>Back</button>
          <button className="setup-submit" data-finish={step === "plan" || step === "preferences" || undefined}>{
            step === "plan" ? "Use this plan"
              : step === "preferences" ? custom ? "Let's train" : "See my plan"
              : "Continue"
          }</button>
        </div>
      </footer>
    </form>
  </main>;
}

function BackButton({ onClick }: { onClick: () => void }) {
  return <button type="button" className="setup-back" onClick={onClick}>
    <ChevronLeft size={22} strokeWidth={2.25} aria-hidden="true"/><span>Back</span>
  </button>;
}


function NameField({ value, onChange, autoFocus }: { value: string; onChange: (value: string) => void; autoFocus?: boolean }) {
  return <label>Name
    <input className="setup-value setup-text" value={value} onChange={event => onChange(event.target.value)} maxLength={40} autoComplete="given-name" autoCapitalize="words" enterKeyHint="next" autoFocus={autoFocus} placeholder="Your name"/>
  </label>;
}

function Measure({ label, suffix, value, onChange, autoFocus }: { label: string; suffix: string; value: string; onChange: (value: string) => void; autoFocus?: boolean }) {
  return <label className="setup-measure">{label}
    <span>
      <input className="setup-value" value={value} onChange={event => onChange(event.target.value)} inputMode="decimal" autoComplete="off" enterKeyHint="next" autoFocus={autoFocus} placeholder="—"/>
      <b aria-hidden="true">{suffix}</b>
    </span>
  </label>;
}


/** Shared between the guided step and the Settings form so they cannot drift apart. */
function BodyFields({ p, draft, setDraft, setP, unitLabel }: {
  p: Profile; draft: Draft; setDraft: (update: (current: Draft) => Draft) => void;
  setP: (update: (current: Profile) => Profile) => void; unitLabel: string;
}) {
  return <>
    <fieldset className="setup-options"><legend>Weight units</legend>
      <div className="setup-segments">{(["lb", "kg"] as const).map(unit => <button type="button" key={unit} aria-pressed={p.unit === unit} onClick={() => {
        setP(current => ({ ...current, unit }));
        setDraft(current => current.weight.trim() && Number.isFinite(Number(current.weight))
          ? { ...current, weight: String(Math.round(convertLoad(Number(current.weight), p.unit, unit) * 10) / 10) }
          : current);
      }}>{unit === "lb" ? "lbs" : unit}</button>)}</div>
    </fieldset>
    <Measure label="Body weight" suffix={unitLabel} value={draft.weight} onChange={weight => setDraft(current => ({ ...current, weight }))}/>
    <Measure label="Body fat" suffix="%" value={draft.bodyFat} onChange={bodyFat => setDraft(current => ({ ...current, bodyFat }))}/>
  </>;
}

function Preferences({ p, field, showMode }: {
  p: Profile; field: <K extends keyof Profile>(key: K, value: Profile[K]) => void; showMode: boolean;
}) {
  const custom = p.trainingMode === "custom";
  return <>
    {showMode && <div className="setup-choice" role="group" aria-label="Plan preference">
      <button type="button" aria-pressed={!custom} onClick={() => field("trainingMode", "guided")}><strong>Give me a plan</strong><span>A repeatable starting routine</span></button>
      <button type="button" aria-pressed={custom} onClick={() => field("trainingMode", "custom")}><strong>I'll build my own</strong><span>Add exercises as you train</span></button>
    </div>}
    {!custom && <label>Training goal<Select label="Training goal" value={p.goal} onValueChange={v => field("goal", v as Profile["goal"])} options={["Build muscle", "Build strength", "Body recomposition", "Build consistency", ...(p.goal === "Support getting leaner" ? [p.goal] : [])]}/></label>}
    <fieldset className="setup-options"><legend>Days per week</legend>
      <div className="setup-segments">{[2, 3, 4, 5, 6].map(days => <button type="button" key={days} aria-pressed={p.days === days} onClick={() => field("days", days)}>{days}</button>)}</div>
    </fieldset>
    <label>Where you train<Select label="Where you train" value={p.equipment} onValueChange={v => field("equipment", v as Profile["equipment"])} options={["Full gym", "Dumbbells", "Bodyweight"]}/></label>
    {!custom && <label>Lifting experience<Select label="Lifting experience" value={p.experience} onValueChange={v => field("experience", v as Profile["experience"])} options={[...experienceLevels]}/></label>}
  </>;
}

export default Onboarding;
