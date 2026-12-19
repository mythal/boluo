interface Entry {
  readonly contentKey: string;
  readonly batch: unknown;
  readonly dispose: () => void;
}

/** Compares content because remote edits decode the whole map into new objects. */
export class BatchCache {
  private readonly entries = new Map<string, Entry>();
  private readonly reusable: Map<string, Entry>;

  constructor(previous?: BatchCache) {
    this.reusable = previous?.entries ?? new Map<string, Entry>();
  }

  takeOrBuild<T>(role: string, content: unknown, build: () => T, dispose: (batch: T) => void): T {
    const contentKey = JSON.stringify(content);
    const old = this.reusable.get(role);
    if (old?.contentKey === contentKey) {
      this.reusable.delete(role);
      this.entries.set(role, old);
      return old.batch as T;
    }
    const batch = build();
    this.entries.set(role, { contentKey, batch, dispose: () => dispose(batch) });
    return batch;
  }

  dispose() {
    for (const { dispose } of this.entries.values()) dispose();
    this.entries.clear();
  }
}
