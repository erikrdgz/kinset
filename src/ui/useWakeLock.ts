import { useEffect } from "react";

/**
 * Hold the screen awake.
 *
 * A set takes a couple of minutes and the phone sits on the bench through all of it,
 * so by the time it is picked up again the screen has locked and the logging costs a
 * passcode. The lock is held only while the argument is true — a workout is open —
 * and dropped the moment it is not, because holding it on the rest of the app would
 * be a battery leak nobody asked for.
 *
 * The browser revokes the lock whenever the page is hidden, and never hands it back
 * on its own, so it is re-acquired on the way back to visible. Safari below 16.4 and
 * every browser without a secure context have no Wake Lock API at all; there is no
 * fallback worth the trouble, so it simply does nothing there.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = async () => {
      if (cancelled || document.visibilityState !== "visible") return;
      try {
        sentinel = await navigator.wakeLock.request("screen");
        // Losing the lock is normal (a tab switch, the OS stepping in), not an error.
        if (cancelled) void sentinel.release().catch(() => {});
      } catch {
        sentinel = null;
      }
    };

    const onVisible = () => { if (document.visibilityState === "visible") void acquire(); };

    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release().catch(() => {});
    };
  }, [active]);
}
