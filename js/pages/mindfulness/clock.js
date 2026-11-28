// Pausable stopwatch based on timestamps, so elapsed time stays accurate even
// when the browser throttles timers in background tabs.

export function createClock() {
  let startedAt = null;   // performance-independent wall clock ms when the current run began
  let banked = 0;         // ms accumulated from previous runs

  return {
    get running() {
      return startedAt != null;
    },
    get started() {
      return startedAt != null || banked > 0;
    },
    start() {
      if (startedAt == null) startedAt = Date.now();
    },
    pause() {
      if (startedAt == null) return;
      banked += Date.now() - startedAt;
      startedAt = null;
    },
    reset() {
      startedAt = null;
      banked = 0;
    },
    /** Elapsed milliseconds across all runs. */
    elapsedMs() {
      return banked + (startedAt == null ? 0 : Date.now() - startedAt);
    },
    elapsed() {
      return this.elapsedMs() / 1000;
    },
    /** Move the clock to an absolute elapsed position (seconds). */
    seek(sec) {
      banked = Math.max(0, sec * 1000);
      if (startedAt != null) startedAt = Date.now();
    },
  };
}

/** Calls `fn` repeatedly while active. Returns { stop }. */
export function ticker(fn, interval = 200) {
  const id = setInterval(fn, interval);
  return { stop: () => clearInterval(id) };
}
