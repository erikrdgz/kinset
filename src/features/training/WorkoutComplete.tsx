import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

/** A deliberate finish moment, shown only after the workout is saved. */
export function WorkoutComplete({ onDone }: { onDone:() => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    element?.focus({ preventScroll:true });
    // Let the finishing gesture release before offering the next keyboard target.
    const timer = window.setTimeout(() => button.current?.focus({ preventScroll:true }), 500);
    return () => {
      window.clearTimeout(timer);
      element?.close();
    };
  }, []);
  return createPortal(<dialog ref={dialog} tabIndex={-1} className="workout-celebration" aria-labelledby="workout-complete-title" onCancel={event => { event.preventDefault(); onDone(); }}>
    <span className="workout-celebration-disc" aria-hidden="true"/>
    <div className="workout-celebration-copy"><h1 id="workout-complete-title"><span>GOOD</span>{' '}<span>WORK.</span></h1><p>Workout complete</p></div>
    <button ref={button} type="button" className="workout-celebration-done" onClick={onDone}>Done</button>
  </dialog>, document.body);
}
