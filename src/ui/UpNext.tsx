import { ArrowRight } from "lucide-react";

/**
 * What comes after this.
 *
 * The same component between exercises, on Today once the day is done, and under the
 * summary — because they are the same moment in the loop ("that's finished, what's
 * next?") and three different buttons for it was why the app felt scattered. It is
 * type on the ground rather than a filled card: the next thing is information you
 * read, and the arrow is there for when you want to act on it.
 */
export function UpNext({ label, name, onClick, ariaLabel }: {
  label: string; name: string; onClick: () => void; ariaLabel?: string;
}) {
  return <button type="button" className="up-next" onClick={onClick} aria-label={ariaLabel ?? `${label}: ${name}`}>
    <span><small className="up-next-label">{label}</small>{name}</span>
    <ArrowRight size={34} aria-hidden="true"/>
  </button>;
}
