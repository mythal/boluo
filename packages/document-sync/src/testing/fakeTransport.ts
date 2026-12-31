import {
  type AppendRequest,
  type AppendResult,
  type Continuation,
  type DocumentTransport,
  type OpenedDocument,
  type Outcome,
} from '../protocol';
import { type FakeServer } from './fakeServer';

export type Fault = 'none' | 'request-lost' | 'response-lost';

export type SentRequest =
  | { readonly kind: 'open' }
  | ({ readonly kind: 'append' } & AppendRequest)
  | { readonly kind: 'updates'; readonly afterSeq: number };

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class FakeTransport implements DocumentTransport {
  readonly sent: SentRequest[] = [];
  /** Time to reach the server, and the same again for the response. */
  latency: () => number = () => 10;
  nextFault: () => Fault = () => 'none';
  mostInFlight = 0;
  private inFlight = 0;

  constructor(private readonly server: FakeServer) {}

  open(): Promise<Outcome<OpenedDocument>> {
    return this.send({ kind: 'open' }, () => this.server.open());
  }

  append(request: AppendRequest): Promise<Outcome<AppendResult>> {
    const payload = request.payload.slice();
    return this.send({ kind: 'append', ...request, payload }, () => this.server.append(request));
  }

  updates(afterSeq: number): Promise<Outcome<Continuation>> {
    return this.send({ kind: 'updates', afterSeq }, () => this.server.updatesAfter(afterSeq));
  }

  get appends() {
    return this.sent.filter((request) => request.kind === 'append');
  }

  private async send<T>(request: SentRequest, handle: () => Outcome<T>): Promise<Outcome<T>> {
    this.sent.push(request);
    this.inFlight += 1;
    this.mostInFlight = Math.max(this.mostInFlight, this.inFlight);
    const fault = this.nextFault();
    await wait(this.latency());
    const outcome: Outcome<T> =
      fault === 'request-lost' || this.server.isDown ? { kind: 'unknown' } : handle();
    await wait(this.latency());
    this.inFlight -= 1;
    return fault === 'response-lost' ? { kind: 'unknown' } : outcome;
  }
}
