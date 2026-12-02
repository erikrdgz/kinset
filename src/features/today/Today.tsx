import { ArrowRight, ChevronRight, Check, List } from 'lucide-react';
import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { activeDuration, weightUnitLabel, completedSetCount, findExercise, loadVolume, type Journal, type Profile } from '../../domain';
import { nextWorkout, prescriptionText } from '../training/workout';
import type { Route } from '../../app/routes';
import { weekContext, resumeIndex } from './model';
import { Sheet } from '../../ui/Sheet';
import { workoutPhoto } from '../training/exercisePhoto';
import { WorkoutProgress } from '../../ui/WorkoutProgress';
import { UpNext } from '../../ui/UpNext';

export function Today({ journal, profile, go, onStart }: { journal: Journal; profile: Profile; go: (route: Route) => void; onStart: (index?: number) => void }) {
  const [lineup, setLineup] = useState(false);
  const reduce = useReducedMotion();
  const workout = nextWorkout(journal, profile);
  const active = journal.active;
  const week = weekContext(journal, profile.days);
  const session = active ?? week.today[0];
  const finishedToday = !active && Boolean(session);
  const entries = session ? session.entries.map(e => ({ id: e.entryId, name: e.exerciseName, sets: e.sets.length, target: e.targetReps ?? '', done: e.sets.every(s => s.done) })) : workout.entries.map((e, i) => ({ id: `${e.exerciseId}-${i}`, name: findExercise(e.exerciseId)?.name ?? e.exerciseId, sets: e.sets, target: prescriptionText(e), done: false }));
  const volume = loadVolume({ ...journal, sessions: week.sessions }, profile.unit);
  const minutes = Math.round(week.sessions.reduce((n, s) => n + activeDuration(s).ms, 0) / 60000);
  const title = session?.name ?? workout.name;
  /**
   * What the finished day amounts to.
   *
   * The screen used to mark it with a tick and leave the hero's progress bar sitting
   * underneath, mostly unfilled — a workout you chose to end at eight of twenty-eight
   * sets was reported as a job abandoned. What you actually did is the load you moved,
   * the sets you logged and the time it took, so that is what the band carries.
   */
  const done = session && finishedToday
    ? {
        volume: loadVolume({ ...journal, sessions: [session] }, profile.unit),
        sets: completedSetCount(session),
        minutes: Math.round(activeDuration(session).ms / 60000),
      }
    : null;
  const next = active ? entries[resumeIndex(active)] : null;
  const openWorkout = (index?:number) => {
    setLineup(false);
    if (finishedToday && session) go({ name:'summary', sessionId:session.id });
    else onStart(index);
  };
  return <div className="today-composition">
    <header className="home-heading"><h1>Today</h1><span>{new Date().toLocaleDateString(undefined, { weekday:'short', day:'numeric', month:'short' })}</span></header>
    <div className="home-layout">
      <section className="home-launch" aria-label={finishedToday ? 'Completed workout' : 'Today’s workout'}>
        <div className="home-artwork" data-progress data-done={finishedToday || undefined}><img className="home-context-image" src={workoutPhoto(title)} alt=""/>
          {/* The day's mark. Three bands of the brand colour take the photograph in
              sequence rather than together, so the hero arrives as something that
              happened to the screen instead of a state it was always in. */}
          {finishedToday && <span className="home-burn" aria-hidden="true">
            {[0, 1, 2].map(band => <motion.i key={band}
              initial={{ scaleX: reduce ? 1 : 0 }} animate={{ scaleX: 1 }}
              transition={{ duration: reduce ? 0 : .3, delay: reduce ? 0 : band * .075, ease: [.2, 0, 0, 1] }}/>)}
          </span>}
          <div className="home-workout-copy">{finishedToday && <small className="home-state">Finished today</small>}<h2 data-long={title.length > 14 || undefined}>{title}</h2></div>
          {!finishedToday && <WorkoutProgress session={session} plannedSets={entries.reduce((total, entry) => total + entry.sets, 0)}/>}
          <button className="home-lineup" onClick={() => setLineup(true)}><List size={18}/>{entries.length ? `${entries.length} ${entries.length === 1 ? 'exercise' : 'exercises'}` : 'Build as you go'}<ChevronRight size={18}/></button>
        </div>
        {next && <div className="home-current"><span>Continue with</span><strong>{next.name}</strong></div>}
        {done && <div className="home-done">
          <div className="home-done-figures">
            {/* A session of bodyweight or machine work has no comparable load, so the
                figure is left out rather than reported as a zero anybody lifted. */}
            {done.volume.includedSets > 0 && <span><strong>{done.volume.total.toLocaleString(undefined, { maximumFractionDigits:0 })}<i>{weightUnitLabel(profile.unit, done.volume.total)}</i></strong><small>Lifted</small></span>}
            <span><strong>{done.sets}</strong><small>Sets</small></span>
            {/* A session recorded without elapsed time has no minutes to report, and
                "0 min" is a figure nobody trained. */}
            {done.minutes > 0 && <span><strong>{done.minutes}</strong><small>Min</small></span>}
          </div>
        </div>}
        {done
          ? <button className="home-review" onClick={() => openWorkout()}>View workout<ArrowRight size={20}/></button>
          : <button className="home-start" onClick={() => openWorkout()}>{active ? 'Continue workout' : 'Start workout'}<ArrowRight size={22}/></button>}
        {finishedToday && <UpNext label="Up next" name={workout.name} onClick={() => onStart()}/>}
      </section>
      <aside className="home-insight" aria-label="Training progress">
        <div className="home-week"><button className="home-week-count" onClick={() => go({ name:'progress' })}><strong>{week.sessions.length}<span>/{profile.days}</span></strong><span>Workouts this week</span></button><div className="home-week-side"><strong>{volume.includedSets ? volume.total.toLocaleString(undefined, { maximumFractionDigits:0 }) : minutes}<span>{volume.includedSets ? weightUnitLabel(profile.unit, volume.total) : 'min'}</span></strong><span>{volume.includedSets ? 'Lifted this week' : 'Training this week'}</span></div></div>
        {week.finished[0] && <button className="home-last" onClick={() => go({ name:'summary', sessionId:week.finished[0].id })}><span><small>Last workout</small><strong>{week.finished[0].name}</strong></span><span>{completedSetCount(week.finished[0])} sets<ChevronRight size={18}/></span></button>}
      </aside>
    </div>
    {lineup && <Sheet title={title} onClose={() => setLineup(false)}><ol className="workout-list">{entries.map((entry, i) => <li key={entry.id}><button onClick={() => openWorkout(i)}><span>{i+1}</span><strong>{entry.name}<small>{entry.sets} × {entry.target}</small></strong>{entry.done ? <Check size={20}/> : <ChevronRight size={20}/>}</button></li>)}</ol>{!finishedToday && <button className="sheet-action" onClick={() => { setLineup(false); go({ name:'train' }); }}>Change plan<ArrowRight size={20}/></button>}</Sheet>}
  </div>;
}
export default Today;
