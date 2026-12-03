/**
 * Publish the software keyboard's height as `--keyboard-inset`, and the fact of it as
 * `data-keyboard` on the root element.
 *
 * The viewport meta asks for `interactive-widget=resizes-content`, which Chrome
 * honours by shrinking the layout viewport when the keyboard opens — so in a desktop
 * browser's phone emulator a bottom-anchored button politely moves up and everything
 * looks fine. iOS does no such thing. It leaves the layout viewport at full height and
 * draws the keyboard over the top, so anything near the bottom of the page is simply
 * covered, and the page is not scrollable because its content still fits.
 *
 * On the weight step of setup that is fatal rather than untidy: the field takes a
 * numeric keypad, which has no return key, and Continue sits under the keyboard — so
 * there is no way at all to go on. The same shape of problem covers the slide control
 * while a set is being logged.
 *
 * visualViewport reports the part of the page actually on screen, so the difference
 * between it and the window is the keyboard. Screens that own their bottom edge fit
 * themselves into what is left.
 */

/** Rough share of the window an iOS keyboard and its accessory bar take up. */
const GUESS = 0.46;

/** A focus this soon after a touch is the keypad the user asked for. */
const GESTURE_WINDOW = 700;

/** How long to believe the guess for, before the measurement has to speak for itself. */
const PROVISIONAL_LIFE = 1200;

const typesInto = (node: EventTarget | null) =>
  !!node &&
  (node instanceof HTMLTextAreaElement ||
    (node instanceof HTMLInputElement &&
      !["button", "submit", "reset", "checkbox", "radio", "range", "file", "color"].includes(node.type)) ||
    (node instanceof HTMLElement && node.isContentEditable));

export function trackKeyboardInset() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const root = document.documentElement;
  // Only a touch device has a software keyboard to make room for. A desktop browser
  // with a focused field must not have its screens halved.
  const touch = window.matchMedia("(pointer: coarse)").matches;
  let frame = 0;
  // The last height a keyboard actually took on this device, so the guess below only
  // has to be a guess once.
  let measured = 0;
  // When the screen was last touched, and until when a focus that followed one is
  // allowed to stand in for a measurement.
  let touched = -Infinity;
  let provisionalUntil = 0;
  let expiry = 0;

  const apply = () => {
    frame = 0;
    // offsetTop deliberately plays no part. It is how far iOS has slid the page up to
    // reveal the focused field, which is a different quantity from the keyboard's
    // height; subtracting it makes the inset shrink by exactly as much as the page
    // scrolled, so a screen sized against it settles one scroll short of fitting.
    const covered = window.innerHeight - viewport.height;
    // Small negative values show up mid-animation; a few pixels are not a keyboard.
    if (covered > 24) measured = Math.round(covered);
    // While a field has focus the keyboard is up even when the viewport has not caught
    // up yet — during its opening animation, and on the frame of the focus itself.
    // That frame matters: iOS decides how far to slide the page before any resize
    // event fires, so a screen that waits for the measurement is measured at full
    // height, found too tall, and slid up by the difference, cutting off its own
    // heading. Standing the layout down on focus means there is nothing to slide.
    const open =
      covered > 24 || (performance.now() < provisionalUntil && typesInto(document.activeElement));
    const inset = open ? measured || Math.round(window.innerHeight * GUESS) : 0;
    root.style.setProperty("--keyboard-inset", `${inset}px`);
    // A flag as well as a figure: a screen that has to lay itself out differently
    // while the keypad is up cannot ask a media query, because iOS leaves the layout
    // viewport at full height and nothing a media query can see has changed.
    if (open) root.dataset.keyboard = "";
    else delete root.dataset.keyboard;
  };

  const schedule = () => {
    if (frame) return;
    frame = requestAnimationFrame(apply);
  };

  const noteTouch = () => {
    touched = performance.now();
  };
  // Pointer events cover the stylus and the trackpad; touchstart is the belt and
  // braces for anything reporting only the older family.
  document.addEventListener("pointerdown", noteTouch, true);
  document.addEventListener("touchstart", noteTouch, true);

  document.addEventListener(
    "focusin",
    (event) => {
      // iOS opens the keyboard for a field the user tapped into and refuses to open
      // one for a field a script focused by itself, so a step that autofocuses its
      // input gets the focus without the keypad. Only a focus that followed a touch
      // is taken as a keyboard on its way; otherwise the layout would stand down for
      // one that never arrives.
      const gestured = touch && performance.now() - touched < GESTURE_WINDOW;
      if (gestured && typesInto(event.target)) {
        provisionalUntil = performance.now() + PROVISIONAL_LIFE;
        // The guess holds only until the real thing can be measured. If no keyboard
        // turns up in that time, this puts the screen back.
        clearTimeout(expiry);
        expiry = window.setTimeout(apply, PROVISIONAL_LIFE + 32);
      }
      apply();
    },
    true,
  );
  // Blur is the earliest the keyboard is known to be gone.
  document.addEventListener(
    "focusout",
    () => {
      provisionalUntil = 0;
      schedule();
    },
    true,
  );

  viewport.addEventListener("resize", schedule);
  viewport.addEventListener("scroll", schedule);
  apply();
}
