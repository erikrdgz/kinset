import { describe, expect, it } from 'vitest';
import { activityMonths } from './ActivityMonths';
import type { Session2 } from '../domain';
const session = (finishedAt: Date, status: Session2['status'] = 'finished'): Session2 => ({ id:finishedAt.toISOString(), version:1, type:'strength', status, name:'Test', startedAt:finishedAt.toISOString(), finishedAt:finishedAt.toISOString(), unit:'lb', plannedDetailAvailable:true, intervals:[], entries:[] });
describe('training calendar', () => {
  it('rolls across years and counts only finished workouts in their local month', () => {
    const months = activityMonths([session(new Date(2026,11,31,23,59)), session(new Date(2027,0,1,0,1)), session(new Date(2027,0,1,12)), session(new Date(2027,0,2), 'active')], new Date(2027,0,4));
    expect(months.map(m => [m.start.getFullYear(), m.start.getMonth()])).toEqual([[2026,10],[2026,11],[2027,0]]);
    expect(months.map(m => m.workouts.length)).toEqual([0,1,2]);
    expect(months[2].cells.find(c => c?.day === 1)?.count).toBe(2);
    expect(months[2].cells.find(c => c?.day === 5)?.future).toBe(true);
  });
  it('keeps February accurate and uses empty padding rather than fake days', () => {
    const month = activityMonths([], new Date(2028,1,29))[2];
    expect(month.cells).toHaveLength(42);
    expect(month.cells.filter(Boolean)).toHaveLength(29);
    expect(month.cells.filter(c => c?.count)).toHaveLength(0);
  });
});
