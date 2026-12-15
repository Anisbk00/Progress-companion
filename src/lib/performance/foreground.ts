// One timer per active task. A hidden or offline document never starts a poll.
export function foregroundTask(
  run: (signal: AbortSignal) => Promise<void>,
  delay: number,
  requiresNetwork = false,
  eventName?: string,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active: AbortController | undefined;
  let disposed = false;
  let again = false;
  const ready = () => !disposed && !document.hidden && (!requiresNetwork || navigator.onLine !== false);

  async function tick() {
    if (!ready() || active) return;
    const controller = new AbortController();
    active = controller;
    try {
      await run(controller.signal);
    } catch {
      // Non-critical background work can retry at the next interval.
    } finally {
      if (active === controller) {
        active = undefined;
        if (ready()) timer = setTimeout(tick, again ? 0 : delay);
        again = false;
      }
    }
  }

  function schedule() {
    clearTimeout(timer);
    if (!ready()) {
      active?.abort();
      active = undefined;
      again = false;
    } else if (active) {
      again = true;
    } else {
      timer = setTimeout(tick, 0);
    }
  }

  document.addEventListener('visibilitychange', schedule);
  if (requiresNetwork) {
    window.addEventListener('online', schedule);
    window.addEventListener('offline', schedule);
  }
  if (eventName) window.addEventListener(eventName, schedule);
  schedule();
  return () => {
    disposed = true;
    schedule();
    document.removeEventListener('visibilitychange', schedule);
    window.removeEventListener('online', schedule);
    window.removeEventListener('offline', schedule);
    if (eventName) window.removeEventListener(eventName, schedule);
  };
}
