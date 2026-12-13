import type { JsonValue } from '@boluo/api';

export const AWARENESS_THROTTLE_MS = 100;
export const AWARENESS_REFRESH_MS = 10_000;
/** Keeps a tap on a phone visible to others. */
export const AWARENESS_LINGER_MS = 3_000;

/** An object, so that it can grow fields and never collides with `null`, which clears it. */
export type AwarenessState = { [key in string]: JsonValue };

type TimerHandle = ReturnType<typeof setTimeout>;

interface Current {
  readonly state: AwarenessState;
  readonly serialized: string;
  readonly linger: TimerHandle | null;
}

interface Sent {
  readonly serialized: string;
  readonly refresh: TimerHandle;
}

export class AwarenessPublisher {
  private current: Current | null = null;
  private sent: Sent | null = null;
  private lastSentAt = -Infinity;
  private flushTimer: TimerHandle | null = null;

  constructor(private readonly send: (state: AwarenessState | null) => void) {}

  set(state: AwarenessState | null, immediate = false): void {
    if (state != null) {
      this.update(state, immediate);
    } else if (this.current != null && this.current.linger == null) {
      const linger = setTimeout(() => this.update(null), AWARENESS_LINGER_MS);
      this.current = { ...this.current, linger };
    }
  }

  clearNow(): void {
    if (this.flushTimer != null) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    this.replaceCurrent(null);
    if (this.sent != null) this.sendNow();
  }

  reconnected(): void {
    this.forgetSent();
    if (this.current != null) this.sendNow();
  }

  private update(state: AwarenessState | null, immediate = false): void {
    const next = state == null ? null : { state, serialized: JSON.stringify(state), linger: null };
    const changed = next?.serialized !== this.current?.serialized;
    this.replaceCurrent(next);
    if (immediate) {
      if (this.flushTimer != null) clearTimeout(this.flushTimer);
      this.flushTimer = null;
      if (this.current?.serialized !== this.sent?.serialized) this.sendNow();
    } else if (changed) {
      this.flush();
    }
  }

  private replaceCurrent(next: Current | null): void {
    if (this.current?.linger != null) clearTimeout(this.current.linger);
    this.current = next;
  }

  private flush(): void {
    if (this.flushTimer != null) return;
    const wait = this.lastSentAt + AWARENESS_THROTTLE_MS - Date.now();
    if (wait > 0) {
      this.flushTimer = setTimeout(() => {
        this.flushTimer = null;
        this.flush();
      }, wait);
      return;
    }
    if (this.current?.serialized !== this.sent?.serialized) this.sendNow();
  }

  private sendNow(): void {
    const current = this.current;
    this.send(current?.state ?? null);
    this.lastSentAt = Date.now();
    this.forgetSent();
    if (current != null) {
      const refresh = setTimeout(() => this.sendNow(), AWARENESS_REFRESH_MS);
      this.sent = { serialized: current.serialized, refresh };
    }
  }

  private forgetSent(): void {
    if (this.sent != null) clearTimeout(this.sent.refresh);
    this.sent = null;
  }
}
