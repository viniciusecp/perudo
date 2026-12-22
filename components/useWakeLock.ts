"use client";

import { useEffect } from "react";

/**
 * Keeps the screen on while the component is showing. The browser drops the
 * lock whenever the app leaves the screen, so it is asked for again on the way
 * back, and on taps in case it was refused (some browsers want a tap first).
 */
export function useWakeLock() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let asking = false;
    let stopped = false;

    const keepAwake = async () => {
      if (asking || (lock && !lock.released) || document.visibilityState !== "visible") return;
      asking = true;
      try {
        const granted = await navigator.wakeLock.request("screen");
        if (stopped) void granted.release();
        else lock = granted;
      } catch {
        // Refused (low battery, for example): the screen turns off as usual.
      } finally {
        asking = false;
      }
    };

    void keepAwake();
    document.addEventListener("visibilitychange", keepAwake);
    document.addEventListener("click", keepAwake);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", keepAwake);
      document.removeEventListener("click", keepAwake);
      void lock?.release();
    };
  }, []);
}
