import { completedSetCount, type Journal, type Session2 } from "../../domain";

export function weekContext(journal: Journal, target: number, now = new Date()) {
  const start = new Date(now); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  const end = new Date(start); end.setDate(end.getDate() + 7);
  const finished = journal.sessions.filter(s => s.status === "finished" && s.finishedAt).sort((a, b) => Date.parse(b.finishedAt!) - Date.parse(a.finishedAt!));
  const sessions = finished.filter(s => Date.parse(s.finishedAt!) >= +start && Date.parse(s.finishedAt!) < +end);
  const today = sessions.filter(s => new Date(s.finishedAt!).toDateString() === now.toDateString());
  const title = journal.active ? "Pick up where you left off." : today.length ? "Work put in." : !finished.length ? "Let's get started." : sessions.length >= target ? "Week well spent." : sessions.length === target - 1 ? "Finish strong." : sessions.length ? "Keep it going." : "A fresh week.";
  return { start, end, sessions, finished, today, title, sets: sessions.reduce((n, s) => n + completedSetCount(s), 0) };
}

export function resumeIndex(session: Session2) {
  const focused = session.entries.findIndex(e => e.entryId === session.focusEntryId && !e.skipped && e.sets.some(s => !s.done));
  if (focused >= 0) return focused;
  const index = session.entries.findIndex(e => !e.skipped && e.sets.some(s => !s.done));
  return index < 0 ? Math.max(0, session.entries.length - 1) : index;
}
