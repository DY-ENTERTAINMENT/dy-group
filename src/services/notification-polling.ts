export function notificationPollDelay(failures: number, unavailable: boolean, random = Math.random()) {
  const base = unavailable ? 180_000 : Math.min(60_000 * 2 ** Math.min(failures, 3), 240_000);
  return base + (random * 16_000 - 8_000);
}

// Queue a single exclusive lock per account. Release both the held lock and
// queued requests when a tab leaves the foreground or changes account.
export function createNotificationLeadership(
  locks: LockManager | undefined,
  key: string,
  change: (leader: boolean) => void,
  focused: () => boolean,
) {
  let active = false;
  let leader = false;
  let fallback = !locks;
  let controller: AbortController | undefined;
  let release: (() => void) | undefined;
  const publish = (next: boolean) => {
    if (leader !== next) {
      leader = next;
      change(next);
    }
  };

  function update() {
    if (!active || fallback) {
      controller?.abort();
      controller = undefined;
      release?.();
      release = undefined;
      publish(active && focused());
      return;
    }
    if (!locks || controller) return;
    const attempt = new AbortController();
    controller = attempt;
    void locks.request(key, { signal: attempt.signal }, async () => {
      if (!active || attempt !== controller) return;
      await new Promise<void>(resolve => {
        release = resolve;
        publish(true);
      });
    }).catch(() => {
      if (attempt === controller && !attempt.signal.aborted) {
        fallback = true;
        update();
      }
    });
  }

  function setActive(value: boolean) {
    active = value;
    update();
  }

  function yieldToFocusedTab() {
    if (fallback || !leader || focused()) return;
    setActive(false);
    setActive(true);
  }

  return { setActive, yieldToFocusedTab };
}
