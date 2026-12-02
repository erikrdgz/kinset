import { describe, expect, it } from 'vitest';
import { applyCommand, emptyJournal, type Profile } from '../../domain';
import { buildSession } from './workout';
import { currentSet, restSuggestion } from './setFlow';

const profile: Profile = { name:'Test', goal:'Build muscle', days:3, equipment:'Full gym', experience:'New to lifting', unit:'lb', weight:'', height:'' };
const make = () => buildSession(profile, { name:'Test', planName:'Test', unmet:[], entries:[{ exerciseId:'goblet', sets:3, repsMin:8, repsMax:12 }] });
const log = (session: ReturnType<typeof make>, index: number, load=145, reps=6) => applyCommand(session, { type:'completeSet', entryId:session.entries[0].entryId, setId:session.entries[0].sets[index].id, load, reps });

describe('one-set workout flow', () => {
  it('offers only the first unfinished set, then carries the logged values into the next', () => {
    const session = make();
    expect(currentSet(session.entries[0], emptyJournal, 'lb')?.index).toBe(0);
    const next = log(session, 0);
    expect(currentSet(next.entries[0], emptyJournal, 'lb')).toMatchObject({ index:1, load:145, reps:6 });
    expect(next.entries[0].sets[1].done).toBe(false);
    expect(next.restUntil).toBeUndefined();
  });
  it('preserves edits to an unfinished set instead of replacing them with suggestions', () => {
    const session = log(make(), 0);
    const edited = applyCommand(session, { type:'editSet', entryId:session.entries[0].entryId, setId:session.entries[0].sets[1].id, load:150, reps:5 });
    expect(currentSet(edited.entries[0], emptyJournal, 'lb')).toMatchObject({ index:1, load:150, reps:5 });
  });
  it('returns to an undone set with its saved values', () => {
    const session = log(log(make(), 0), 1, 150, 5);
    const undone = applyCommand(session, { type:'uncompleteSet', entryId:session.entries[0].entryId, setId:session.entries[0].sets[0].id });
    expect(currentSet(undone.entries[0], emptyJournal, 'lb')).toMatchObject({ index:0, load:145, reps:6 });
  });
  it('shows completion only after all sets are logged, and hides skipped exercises', () => {
    const session = log(log(log(make(), 0), 1), 2);
    expect(currentSet(session.entries[0], emptyJournal, 'lb')).toBeNull();
    expect(currentSet({ ...make().entries[0], skipped:true }, emptyJournal, 'lb')).toBeNull();
  });
  it('uses the previous session when no set has been logged yet', () => {
    const finished = applyCommand(log(make(), 0), { type:'finish' });
    expect(currentSet(make().entries[0], { ...emptyJournal, sessions:[finished] }, 'lb')).toMatchObject({ index:0, load:145, reps:6 });
  });
  it('only suggests a timer duration without starting it', () => {
    expect(restSuggestion('goblet')).toBe(120);
    expect(make().restUntil).toBeUndefined();
  });
});
