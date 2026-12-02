import { useId, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { ArrowRight, Check, ChevronsRight } from "lucide-react";
import { FINISH_THRESHOLD, initialFinishGesture, nextFinishGesture, type FinishGestureAction } from "./slideFinishGesture";
import "./slide-to-finish.css";

/** Finishing is confirmed by a completed horizontal gesture, not a second dialog. */
export function SlideToFinish({ onComplete, action = "Finish workout", prompt = "Slide to finish workout", completedText = "Workout finished", tone = "quiet" }: { onComplete: () => void | boolean; action?: string; prompt?: string; completedText?: string; tone?: "quiet" | "primary" }) {
  const [gesture, setGesture] = useState(initialFinishGesture);
  const current = useRef(initialFinishGesture);
  const track = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const distanceRef = useRef(0);
  const baseRef = useRef(64);
  const [travel, setTravel] = useState(0);
  const [error, setError] = useState("");
  const instructions = useId();
  const committed = gesture.mode === "committed";
  const ready = gesture.value >= FINISH_THRESHOLD;

  const dispatch = (action: FinishGestureAction) => {
    const previous = current.current;
    const next = nextFinishGesture(previous, action);
    current.current = next;
    if (thumb.current) {
      thumb.current.style.transform = `translateX(${next.value * distanceRef.current}px)`;
      thumb.current.setAttribute("aria-valuenow", String(Math.round(next.value * 100)));
      thumb.current.setAttribute("aria-valuetext", next.mode === "committed" ? completedText : next.value >= FINISH_THRESHOLD ? next.mode === "keyboard" ? "Ready. Press Enter to confirm." : "Ready. Release to confirm." : `${Math.round(next.value * 100)} percent`);
    }
    if (fill.current) fill.current.style.transform = `scaleX(${(baseRef.current + next.value * distanceRef.current) / (distanceRef.current + baseRef.current)})`;
    if (action.type !== "move" || next.mode !== previous.mode || (next.value >= FINISH_THRESHOLD) !== (previous.value >= FINISH_THRESHOLD)) setGesture(next);
    if (next.mode === "committed" && previous.mode !== "committed") {
      try {
        if (onComplete() === false) {
          current.current = initialFinishGesture;
          setGesture(initialFinishGesture);
          if (fill.current) fill.current.style.transform = "scaleX(0)";
        }
      }
      catch {
        current.current = initialFinishGesture;
        setGesture(initialFinishGesture);
        if (fill.current) fill.current.style.transform = "scaleX(0)";
        setError("Could not save. Try again.");
      }
    }
  };
  // The handle's inset is the stylesheet's business, so both the travel and the width
  // the fill starts at are read off the DOM rather than written in here. A flush handle
  // runs the whole track; an inset one stops level with its own gutter.
  const measure = () => {
    const size = thumb.current?.offsetWidth ?? 0;
    const gutter = (thumb.current?.offsetLeft ?? 0) * 2;
    const distance = Math.max(0, (track.current?.clientWidth ?? 0) - size - gutter);
    distanceRef.current = distance;
    baseRef.current = size + gutter || 64;
    setTravel(distance);
    return distance;
  };
  const pointerAction = (event: PointerEvent<HTMLDivElement>, type: "move" | "release") => {
    dispatch({ type, pointerId: event.pointerId, x: event.clientX, y: event.clientY });
    if (type === "release" && event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const label = committed ? completedText : ready ? (gesture.mode === "keyboard" ? "Press Enter" : "Release to confirm") : prompt;

  return <div className="slide-finish" data-state={gesture.mode} data-ready={ready || undefined} data-tone={tone}>
    <div className="slide-finish-track" ref={track} style={{ "--finish-progress": gesture.value, "--finish-travel": `${travel}px` } as CSSProperties}>
      <span ref={fill} className="slide-finish-fill" aria-hidden="true" />
      <span className="slide-finish-label" aria-hidden="true">{label}</span>
      <ChevronsRight className="slide-finish-destination" size={19} aria-hidden="true" />
      <div ref={thumb} style={{ transform: `translateX(${gesture.value * travel}px)` }} className="slide-finish-thumb" role="slider" tabIndex={committed ? -1 : 0}
        aria-label={action} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(gesture.value * 100)}
        aria-valuetext={committed ? completedText : ready ? (gesture.mode === "keyboard" ? "Ready. Press Enter to confirm." : "Ready. Release to confirm.") : `${Math.round(gesture.value * 100)} percent`}
        aria-describedby={instructions} aria-disabled={committed}
        onPointerDown={(event) => {
          if (committed || !event.isPrimary || event.button !== 0) return;
          setError("");
          const distance = measure();
          if (!distance) return;
          dispatch({ type: "start", pointerId: event.pointerId, x: event.clientX, y: event.clientY, travel: distance });
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => pointerAction(event, "move")}
        onPointerUp={(event) => pointerAction(event, "release")}
        onPointerCancel={() => dispatch({ type: "cancel" })}
        onLostPointerCapture={() => { if (current.current.mode === "dragging") dispatch({ type: "cancel" }); }}
        onBlur={() => { if (current.current.mode === "keyboard") dispatch({ type: "cancel" }); }}
        onKeyDown={(event) => {
          if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End", "Escape", "Enter"].includes(event.key)) return;
          event.preventDefault();
          measure();
          dispatch({ type: "key", key: event.key, repeat: event.repeat });
        }}>
        {committed ? <Check size={22} aria-hidden="true" /> : <ArrowRight size={22} aria-hidden="true" />}
      </div>
    </div>
    <span id={instructions} className="sr-only">Drag the handle fully right and release to {action.toLowerCase()}. With a keyboard, press End then Enter. Escape resets.</span>
    <span className="sr-only" role="status">{committed ? completedText : gesture.mode === "keyboard" && ready ? "Ready. Press Enter." : ""}</span>
    {error && <p className="session-error" role="alert">{error}</p>}
  </div>;
}
