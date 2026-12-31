import type { NoteImage, NotePosition } from '@boluo/note';
import { v4 as uuidv4 } from 'uuid';

export interface UploadRequest {
  readonly file: File;
  readonly signal: AbortSignal;
  /** From 0 to 1. */
  readonly onProgress: (progress: number) => void;
}

export interface ImageUpload {
  readonly id: string;
  readonly name: string;
  readonly position: NotePosition;
  readonly status:
    | { readonly type: 'Uploading'; readonly progress: number }
    | { readonly type: 'Failed'; readonly error: unknown };
}

/** A note that stays loaded, so that an image can be inserted after its pane was closed. */
interface HeldNote {
  readonly insertImage: (position: NotePosition, image: NoteImage) => void;
  readonly release: () => void;
}

interface Options {
  /** Resolves to the id of the asset. */
  readonly upload: (noteKey: string, request: UploadRequest) => Promise<string>;
  /** Calls `onDiscarded` when there is nothing left to insert into. */
  readonly hold: (noteKey: string, onDiscarded: () => void) => HeldNote;
}

interface Entry {
  readonly noteKey: string;
  readonly file: File;
  /** Null exactly while `Failed`, so that closed panes do not keep sessions open forever. */
  readonly note: HeldNote | null;
  readonly abort: AbortController;
  readonly upload: ImageUpload;
}

const NO_UPLOADS: readonly ImageUpload[] = [];

const describeFile = (name: string): string => {
  // What browsers call a picture on the clipboard.
  if (name === 'image.png') return '';
  return name.replace(/\.[^.]*$/, '');
};

/** Uploads images one after the other, so that they get into the note in the order chosen. */
export class ImageUploads {
  #entries: readonly Entry[] = [];
  #byNote: ReadonlyMap<string, readonly ImageUpload[]> = new Map();
  #queue: Promise<void> = Promise.resolve();
  readonly #listeners = new Set<() => void>();

  constructor(private readonly options: Options) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** The same array until something changes. */
  of(noteKey: string): readonly ImageUpload[] {
    return this.#byNote.get(noteKey) ?? NO_UPLOADS;
  }

  get isUploading(): boolean {
    return this.#entries.some(({ upload }) => upload.status.type === 'Uploading');
  }

  start(noteKey: string, files: readonly File[], position: NotePosition): void {
    const added = files.map((file): Entry => {
      const id = uuidv4();
      const status = { type: 'Uploading', progress: 0 } as const;
      return {
        noteKey,
        file,
        note: this.options.hold(noteKey, () => this.cancel(id)),
        abort: new AbortController(),
        upload: { id, name: file.name, position, status },
      };
    });
    this.#change([...this.#entries, ...added]);
    for (const { upload } of added) this.#enqueue(upload.id);
  }

  retry(id: string): void {
    const current = this.#entries.find(({ upload }) => upload.id === id);
    if (current === undefined || current.note !== null) return;
    const note = this.options.hold(current.noteKey, () => this.cancel(id));
    const abort = new AbortController();
    this.#update(id, { type: 'Uploading', progress: 0 }, { note, abort });
    this.#enqueue(id);
  }

  cancel(id: string): void {
    this.#cancelWhere(({ upload }) => upload.id === id);
  }

  cancelNotes(isCanceled: (noteKey: string) => boolean): void {
    this.#cancelWhere(({ noteKey }) => isCanceled(noteKey));
  }

  #cancelWhere(isCanceled: (entry: Entry) => boolean): void {
    const canceled = this.#entries.filter(isCanceled);
    this.#change(this.#entries.filter((entry) => !isCanceled(entry)));
    for (const { abort, note } of canceled) {
      abort.abort();
      note?.release();
    }
  }

  #enqueue(id: string): void {
    this.#queue = this.#queue.then(() => {
      const signal = this.#entries.find(({ upload }) => upload.id === id)?.abort.signal;
      if (signal === undefined) return;
      const aborted = new Promise<void>((resolve) =>
        signal.addEventListener('abort', () => resolve(), { once: true }),
      );
      return Promise.race([this.#run(id), aborted]);
    });
  }

  async #run(id: string): Promise<void> {
    const entry = this.#entries.find(({ upload }) => upload.id === id);
    if (entry === undefined || entry.note === null) return;
    const { noteKey, file, note, abort } = entry;
    const { signal } = abort;
    try {
      let lastPercent = 0;
      const onProgress = (progress: number) => {
        const percent = Math.round(progress * 100);
        if (percent === lastPercent) return;
        lastPercent = percent;
        this.#update(id, { type: 'Uploading', progress: percent / 100 });
      };
      const assetId = await this.options.upload(noteKey, { file, signal, onProgress });
      if (signal.aborted) return;
      const image = { assetId, description: describeFile(file.name), width: null };
      note.insertImage(entry.upload.position, image);
      this.#change(this.#entries.filter(({ upload }) => upload.id !== id));
      note.release();
    } catch (error) {
      if (signal.aborted) return;
      this.#update(id, { type: 'Failed', error }, { note: null });
      note.release();
    }
  }

  #update(
    id: string,
    status: ImageUpload['status'],
    changes: Partial<Pick<Entry, 'note' | 'abort'>> = {},
  ): void {
    this.#change(
      this.#entries.map((entry) =>
        entry.upload.id === id
          ? { ...entry, ...changes, upload: { ...entry.upload, status } }
          : entry,
      ),
    );
  }

  #change(entries: readonly Entry[]): void {
    this.#entries = entries;
    const byNote = new Map<string, readonly ImageUpload[]>();
    for (const { noteKey, upload } of entries) {
      byNote.set(noteKey, [...(byNote.get(noteKey) ?? []), upload]);
    }
    this.#byNote = byNote;
    this.#listeners.forEach((listener) => listener());
  }
}
