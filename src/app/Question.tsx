import { useRef, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

/**
 * The setup question and its hero answer.
 *
 * They live here rather than inside the guided sequence because the very first screen
 * of the app asks for a name too, and that screen is this one. One question screen,
 * used in both places, so the app cannot show two different designs for one question.
 */

/**
 * Three bands: the question, the answer on the optical centre, and anything
 * trailing on the baseline. Those edges are the same on every step, so the
 * composition holds still while the answers slide through it.
 */
export function Question({ title, children, foot }: { title: string; children: ReactNode; foot?: ReactNode }) {
  return <section className="setup-question">
    <div className="setup-ask">
      <h1>{title}</h1>
      <div className="setup-answer">{children}</div>
    </div>
    <div className="setup-foot">{foot}</div>
  </section>;
}

/**
 * The answer is the page. No field chrome: the value is display type filling the
 * canvas, fading from white into the background the way the mocks set out. The
 * grid-and-shadow-text trick sizes the input to its own content so a suffix can sit
 * against the last glyph.
 */
export function Hero({ label, kind, value, onChange, suffix, maxLength, autoFocus, takeover, onDismissTakeover }: {
  label: string; kind: "text" | "number"; value: string; onChange: (value: string) => void;
  suffix?: string; maxLength?: number; autoFocus?: boolean;
  takeover?: string | null; onDismissTakeover?: () => void;
}) {
  const reduce = useReducedMotion();
  const input = useRef<HTMLInputElement>(null);
  const dimmed = !!takeover;
  // The type size divides the stage by the characters in it, so a long answer
  // shrinks to fit instead of running off both edges. The floor keeps short
  // answers at display scale rather than letting them grow without limit.
  const chars = Math.max(value.length, kind === "number" ? 3 : 5);
  return <div className="hero" data-kind={kind} data-dimmed={dimmed || undefined} style={{ "--hero-chars": chars } as CSSProperties}>
    <div className="hero-value">
      <span className="hero-fit" data-shadow={value || " "}>
        <input
          // size=1 keeps the input's intrinsic width out of the grid sizing, so the
          // shadow text alone decides the column and the suffix sits on the last glyph.
          size={1}
          ref={input} className="setup-value hero-input" aria-label={label} value={value}
          onChange={event => onChange(event.target.value)}
          inputMode={kind === "number" ? "decimal" : "text"}
          autoComplete={kind === "text" ? "given-name" : "off"}
          autoCapitalize={kind === "text" ? "words" : "none"}
          maxLength={maxLength} enterKeyHint="next" autoFocus={autoFocus}
          tabIndex={dimmed ? -1 : undefined}
        />
      </span>
      {suffix && <span className="hero-suffix" aria-hidden="true">{suffix}</span>}
      <AnimatePresence>
        {takeover && <motion.button
          type="button" className="hero-takeover"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.94 }}
          animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.97 }}
          transition={{ duration: reduce ? 0.12 : 0.34, ease: [0.22, 1, 0.36, 1] }}
          onClick={() => { onDismissTakeover?.(); input.current?.focus({ preventScroll: true }); }}
        >{takeover}</motion.button>}
      </AnimatePresence>
    </div>
  </div>;
}
