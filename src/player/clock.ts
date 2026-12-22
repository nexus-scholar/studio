export interface ClockEnvironment {
  requestAnimationFrame?: (callback: FrameRequestCallback) => number;
  cancelAnimationFrame?: (handle: number) => void;
  setTimeout(handler: () => void, timeout?: number): number;
  clearTimeout(handle?: number): void;
  performance?: Performance;
}

export interface Clock {
  /** Cancel any pending frame, then schedule one. */
  schedule(callback: (timestamp: number) => void): void;
  cancel(): void;
}

/** One animation frame at a time, with a timeout fallback for old hosts. */
export function createClock(env: ClockEnvironment): Clock {
  let handle: number | null = null;
  let usingTimeout = false;
  let pending: ((timestamp: number) => void) | null = null;

  function cancel(): void {
    if (handle === null) return;
    if (usingTimeout) env.clearTimeout(handle);
    else if (typeof env.cancelAnimationFrame === 'function') env.cancelAnimationFrame(handle);
    handle = null;
    usingTimeout = false;
    pending = null;
  }

  function schedule(callback: (timestamp: number) => void): void {
    cancel();
    pending = callback;
    if (typeof env.requestAnimationFrame === 'function') {
      usingTimeout = false;
      handle = env.requestAnimationFrame((timestamp) => {
        handle = null;
        const next = pending;
        pending = null;
        if (next) next(timestamp);
      });
    } else {
      usingTimeout = true;
      handle = env.setTimeout(() => {
        handle = null;
        usingTimeout = false;
        const next = pending;
        pending = null;
        if (!next) return;
        const now = env.performance && typeof env.performance.now === 'function'
          ? env.performance.now()
          : Date.now();
        next(now);
      }, 16);
    }
  }

  return { schedule, cancel };
}
