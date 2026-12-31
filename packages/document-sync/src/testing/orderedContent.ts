import { type DocumentContent, type Submission, type SubmissionMode } from '../content';
import { type DocumentSnapshot, type DocumentUpdate } from '../protocol';
import { type Compact } from './fakeServer';

/** The result depends on the order: inserting moves later items, and the last title wins. */
export type Operation =
  | { readonly type: 'insert'; readonly at: number; readonly item: string }
  | { readonly type: 'rename'; readonly title: string };

export interface OrderedState {
  readonly title: string;
  readonly items: readonly string[];
}

type AppliedOperation =
  | { readonly type: 'insert'; readonly at: number; readonly item: string }
  | { readonly type: 'rename'; readonly title: string; readonly previousTitle: string };

const EMPTY: OrderedState = { title: '', items: [] };

const encode = (value: OrderedState | readonly Operation[]): Uint8Array =>
  new TextEncoder().encode(JSON.stringify(value));

export const decodeOperations = (payload: Uint8Array): readonly Operation[] =>
  JSON.parse(new TextDecoder().decode(payload)) as Operation[];

const decodeState = (state: Uint8Array): OrderedState =>
  JSON.parse(new TextDecoder().decode(state)) as OrderedState;

const insertAt = (items: readonly string[], at: number, item: string): readonly string[] => [
  ...items.slice(0, at),
  item,
  ...items.slice(at),
];

const execute = (state: OrderedState, operation: Operation): OrderedState =>
  operation.type === 'insert'
    ? { ...state, items: insertAt(state.items, operation.at, operation.item) }
    : { ...state, title: operation.title };

export const replayOrdered = (
  state: Uint8Array | null,
  payloads: readonly Uint8Array[],
): OrderedState =>
  payloads.flatMap(decodeOperations).reduce(execute, state == null ? EMPTY : decodeState(state));

export const compactOrdered: Compact = (state, payloads) => encode(replayOrdered(state, payloads));

/** Like the grid map: remembers previous values and takes operations back to change what is below. */
export class OrderedContent implements DocumentContent {
  state = EMPTY;
  private submitted: readonly Operation[] = [];
  private pending: readonly Operation[] = [];
  /** How to take back everything unconfirmed, oldest first. */
  readonly loads: { readonly layoutChanged: boolean }[] = [];
  private applied: AppliedOperation[] = [];

  constructor(
    private readonly onEdit: () => void,
    readonly mode: SubmissionMode = 'merge',
  ) {}

  edit(operation: Operation): void {
    this.apply(operation);
    this.pending = [...this.pending, operation];
    this.onEdit();
  }

  canRead(format: number): boolean {
    return format === 1;
  }

  load(snapshot: DocumentSnapshot | null, layoutChanged: boolean): void {
    this.loads.push({ layoutChanged });
    this.changeConfirmed(() => {
      this.state = snapshot == null ? EMPTY : decodeState(snapshot.state);
    });
  }

  receive(updates: readonly DocumentUpdate[], includesSubmission: boolean): void {
    this.changeConfirmed(() => {
      if (includesSubmission) this.submitted = [];
      this.state = updates
        .flatMap((update) => decodeOperations(update.payload))
        .reduce(execute, this.state);
    });
  }

  takeSubmission(): Submission | null {
    if (this.pending.length === 0) return null;
    this.submitted = this.pending;
    this.pending = [];
    return { format: 1, payload: encode(this.submitted) };
  }

  withdrawSubmission(): void {
    this.pending = [...this.submitted, ...this.pending];
    this.submitted = [];
  }

  private changeConfirmed(change: () => void): void {
    for (const operation of [...this.applied].reverse()) this.takeBack(operation);
    this.applied = [];
    change();
    for (const operation of [...this.submitted, ...this.pending]) this.apply(operation);
  }

  private apply(operation: Operation): void {
    this.applied.push(
      operation.type === 'rename'
        ? { ...operation, previousTitle: this.state.title }
        : // Past the end, the item lands at the end.
          { ...operation, at: Math.min(operation.at, this.state.items.length) },
    );
    this.state = execute(this.state, operation);
  }

  private takeBack(operation: AppliedOperation): void {
    if (operation.type === 'rename') {
      if (this.state.title !== operation.title) throw new Error('The title is not what was set');
      this.state = { ...this.state, title: operation.previousTitle };
      return;
    }
    if (this.state.items[operation.at] !== operation.item) throw new Error('The item has moved');
    this.state = {
      ...this.state,
      items: this.state.items.filter((_, index) => index !== operation.at),
    };
  }
}
