import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { type Session2 } from '../domain';
import { Sheet } from './Sheet';

export function activityMonths(sessions: Session2[], now = new Date()) {
  return Array.from({ length: 3 }, (_, i) => {
    const start = new Date(now.getFullYear(), now.getMonth() - 2 + i, 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    const workouts = sessions.filter(s => s.status === 'finished' && s.finishedAt && +new Date(s.finishedAt) >= +start && +new Date(s.finishedAt) < +end);
    const offset = (start.getDay() + 6) % 7;
    const days = new Date(end.getFullYear(), end.getMonth(), 0).getDate();
    return { start, workouts, cells: Array.from({ length: 42 }, (_, index) => {
      const day = index - offset + 1;
      return day < 1 || day > days ? null : { day, count: workouts.filter(s => new Date(s.finishedAt!).getDate() === day).length, future: new Date(start.getFullYear(), start.getMonth(), day) > now };
    }) };
  });
}

export function ActivityMonths({ sessions, onOpenSession }: { sessions: Session2[]; onOpenSession: (id: string) => void }) {
  const [selected, setSelected] = useState<number | null>(null);
  const months = activityMonths(sessions);
  const month = selected === null ? null : months[selected];
  return <>
    <div className="activity-months" aria-label="Training activity over three months">{months.map((month, index) => <button key={month.start.toISOString()} onClick={() => setSelected(index)} aria-label={`${month.start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}: ${month.workouts.length} workouts. View dates`}>
      <span>{month.start.toLocaleDateString(undefined, { month: 'short' })}</span>
      <span className="activity-dots" aria-hidden="true">{month.cells.map((day, i) => <i key={i} data-blank={!day || undefined} data-trained={day && day.count > 0 || undefined} data-future={day?.future || undefined}/>)}</span>
    </button>)}</div>
    {month && <Sheet title={month.start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })} onClose={() => setSelected(null)}><ul className="activity-records">{month.workouts.map(s => <li key={s.id}><button onClick={() => { setSelected(null); onOpenSession(s.id); }}><span>{new Date(s.finishedAt!).toLocaleDateString(undefined, { day: 'numeric', weekday: 'short' })}</span><strong>{s.name}</strong><ChevronRight size={18}/></button></li>)}</ul>{!month.workouts.length && <p className="muted">No workouts recorded this month.</p>}</Sheet>}
  </>;
}
