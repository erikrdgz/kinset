import { describe, expect, it } from 'vitest';
import { workoutCompletion } from './WorkoutProgress';
import { applyCommand, emptyJournal, type Profile } from '../domain';
import { buildSession, nextWorkout } from '../features/training/workout';
const profile:Profile = { name:'Test', goal:'Build muscle', days:4, experience:'Getting back into it', equipment:'Full gym', unit:'lb', weight:'', height:'' };
describe('workout progress', () => {
  it('shows a planned workout at zero before a session exists', () => {
    expect(workoutCompletion(undefined, 15)).toEqual({ completed:0, total:15, percent:0 });
  });
  it('keeps the completed percentage after finishing', () => {
    let s = buildSession(profile, nextWorkout(emptyJournal, profile));
    for (const entry of s.entries) for (const set of entry.sets) {
      s = applyCommand(s, { type:'completeSet', entryId:entry.entryId, setId:set.id, load:145, reps:8 });
    }
    s = applyCommand(s, { type:'finish' });
    expect(workoutCompletion(s).percent).toBe(100);
  });
  it('counts only confirmed sets, and includes completed sets on skipped exercises', () => {
    let s = buildSession(profile, nextWorkout(emptyJournal, profile));
    const total = s.entries.reduce((n,e) => n + e.sets.length,0);
    expect(workoutCompletion(s)).toEqual({ completed:0,total,percent:0 });
    s = applyCommand(s, { type:'completeSet',entryId:s.entries[0].entryId,setId:s.entries[0].sets[0].id,load:145,reps:6 });
    expect(workoutCompletion(s).completed).toBe(1);
    s = applyCommand(s, { type:'skipExercise',entryId:s.entries[0].entryId,skipped:true });
    expect(workoutCompletion(s).total).toBe(total - s.entries[0].sets.length + 1);
    expect(workoutCompletion(s).completed).toBe(1);
  });
  it('does not invent progress for an empty custom session', () => {
    const custom = {...profile,trainingMode:'custom' as const};
    expect(workoutCompletion(buildSession(custom,nextWorkout(emptyJournal,custom)))).toEqual({completed:0,total:0,percent:0});
  });
});
