import { useEffect, useRef, useState, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { achievementKey, type Achievement } from "../../domain/progression";
import { achievementCopy, nextProgramLabel, type AchievementCopy } from "./achievementCopy";
import "./celebration.css";

/**
 * The celebration.
 *
 * One full screen per thing earned, advanced by tapping it.
 *
 * Composed as a poster, not as a card. Everything ranges off one left margin, the type
 * is allowed to run off the edge rather than be shrunk to fit, and the frame carries
 * structure — the mark, an index, rules that span the full bleed, a slab at the foot.
 * Centring everything in a field of colour is what made the first pass read as empty.
 *
 * Two compositions alternate with the ground:
 *   hero  — black ground, the figure is the subject, label stacked beneath a rule
 *   field — accent ground, the figure is oversized and cropped into a low-contrast
 *           field, with the label stacked large and solid on top of it
 * So the big type is the foreground only half the time.
 *
 * Motion is the brand's own: a disc of the card's ground opens from the centre and
 * takes the screen, the figure's outline strokes on and the fill lands with the cold
 * open's tear — ghost offset, hard `steps(1)` slices, warm echo — and the label's words
 * slide out from the left one after another.
 *
 * Two colours and the mark. Nothing on this screen is outside the brand.
 */

/**
 * How the figure arrives. This is the signature: a lot of this look lives in the way
 * type enters, so the entrance is what varies card to card, while the frame's furniture
 * — the mark, the index, the rules, the slab — stays identical every time.
 */
type Entrance = "tear" | "draw" | "fall" | "roll" | "shear";

const entrances: Entrance[] = ["tear", "draw", "fall", "roll", "shear"];

/** FNV-1a: enough to spread a handful of short keys evenly, and the same way every time. */
function hash(key: string) {
  let value = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) {
    value ^= key.charCodeAt(i);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

/** One word per line is the whole look, so a name breaks on its slashes and spaces. */
const linesOf = (text: string) => text.split(/\s*\/\s*|\s+/).filter(Boolean);

const pad = (n: number) => String(n).padStart(2, "0");

type Card = { id: string; kind: "figure" | "name"; copy: AchievementCopy; entrance: Entrance };

function cardsFor(earned: Achievement[], nextProgram?: string): Card[] {
  const cards: Card[] = earned.map(achievement => {
    const key = achievementKey(achievement);
    return {
      id: key,
      kind: "figure" as const,
      copy: achievementCopy(achievement),
      entrance: entrances[hash(key) % entrances.length],
    };
  });
  // Finishing a program is the pivot, not the end: the plan has already been swapped by
  // the time this renders, so the last card is what the lifter is now on.
  if (nextProgram && earned.some(achievement => achievement.kind === "program"))
    cards.push({ id: `next:${nextProgram}`, kind: "name", copy: { value: nextProgram, name: nextProgramLabel }, entrance: "shear" });
  return cards;
}

/** One layer of the figure: the string, a glyph to a span, each on its own delay. */
function Row({ className, value, from }: { className: string; value: string; from: number }): ReactElement {
  return (
    <span className={className}>
      {[...value].map((glyph, i) => (
        <span key={`${glyph}-${i}`} style={{ animationDelay: `${from + i * 70}ms` }}>
          {glyph === " " ? "\u00A0" : glyph}
        </span>
      ))}
    </span>
  );
}

/**
 * The figure.
 *
 * Layers are stacked in one grid cell rather than positioned, so every copy of the
 * string sits in exact register whatever the glyphs are. Which layers exist depends on
 * the entrance: the tear needs its ghost and its slices, the draw needs an outline to
 * draw, and the three that move glyph by glyph need nothing but the fill.
 */
function Figure({ value, entrance }: { value: string; entrance: Entrance }): ReactElement {
  return (
    <div className="cel-fig" data-entrance={entrance} aria-hidden="true">
      {entrance === "draw" && <Row className="cel-g-outline" value={value} from={180}/>}
      {entrance === "tear" && <Row className="cel-g-ghost" value={value} from={660}/>}
      <Row className="cel-g-fill" value={value} from={entrance === "tear" || entrance === "draw" ? 660 : 520}/>
      {entrance === "tear" && <Row className="cel-g-tear" value={value} from={660}/>}
      {entrance === "tear" && <Row className="cel-g-echo" value={value} from={680}/>}
    </div>
  );
}

/** A name set as a stack: one word a line, ranged left, each line a step larger. */
function Stack({ value }: { value: string }): ReactElement {
  const lines = linesOf(value);
  return (
    <p className="cel-stack" aria-hidden="true">
      {lines.map((line, i) => (
        <span key={`${line}-${i}`} data-step={Math.min(i, 2)} style={{ animationDelay: `${300 + i * 110}ms` }}>{line}</span>
      ))}
    </p>
  );
}

export function Celebration({
  achievements: earned,
  nextProgram,
  onDone,
}: {
  achievements: Achievement[];
  nextProgram?: string;
  onDone: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [index, setIndex] = useState(0);

  // Frozen for the life of the screen. Recomputing per render would re-key the card and
  // restart its animation on every state change.
  const [cards] = useState(() => cardsFor(earned, nextProgram));

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    element?.focus({ preventScroll: true });
    // Let the finishing gesture release before offering the next keyboard target.
    const timer = window.setTimeout(() => button.current?.focus({ preventScroll: true }), 500);
    return () => {
      window.clearTimeout(timer);
      element?.close();
    };
  }, []);

  if (!cards.length) return null;
  const at = Math.min(index, cards.length - 1);
  const card = cards[at];
  const more = at < cards.length - 1;
  const label = `${card.copy.value} ${card.copy.name}`;
  const ground = at % 2 ? "accent" : "dark";
  // A name is always set as a stack, so it takes the composition the stack belongs to.
  const layout = card.kind === "name" || at % 2 ? "field" : "hero";

  // The stage itself is the control while there is another card: a cycle you move
  // through at your own pace, with no separate thing to aim at.
  const stage = { className: "cel-stage", "data-layout": layout, "data-kind": card.kind };
  const content = (
    <>
      <header className="cel-meta" aria-hidden="true">
        <span className="cel-mark"/>
        {cards.length > 1 && <span className="cel-index">{pad(at + 1)}<i>/</i>{pad(cards.length)}</span>}
      </header>
      <div className="cel-poster">
        {card.kind === "figure"
          ? <Figure value={card.copy.value} entrance={card.entrance}/>
          : <Stack value={card.copy.value}/>}
        <p className="cel-label">
          {/* Over a stack the label is a caption and stays on one line; as the headline
              it breaks a word to a line, which is the whole look. */}
          {(card.kind === "name" ? [card.copy.name] : linesOf(card.copy.name)).map((word, i) => (
            <span key={`${word}-${i}`} style={{ animationDelay: `${900 + i * 90}ms` }}>{word}</span>
          ))}
        </p>
      </div>
    </>
  );

  return createPortal(
    <dialog
      ref={dialog}
      tabIndex={-1}
      className="cel"
      data-ground={ground}
      style={{ ["--cel-wordmark" as string]: `url(${import.meta.env.BASE_URL}kinset-wordmark.svg)` }}
      aria-label={label}
      onCancel={event => { event.preventDefault(); onDone(); }}
    >
      {/* The ground opens across the whole screen, the slab included, over the colour
          the card before it left behind. */}
      <span key={`${card.id}-disc`} className="cel-disc" aria-hidden="true"/>
      {more
        ? <button key={card.id} {...stage} type="button" aria-label={label} onClick={() => setIndex(current => current + 1)}>{content}</button>
        : <div key={card.id} {...stage}>{content}</div>}
      <button ref={button} type="button" className="cel-done" onClick={onDone}>Done</button>
    </dialog>,
    document.body,
  );
}
