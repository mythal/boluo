import { type DocumentContent, type SubmissionMode } from '../content';
import { DocumentSession } from '../session';
import { type FakeServer } from './fakeServer';
import { FakeTransport } from './fakeTransport';
import { OrderedContent } from './orderedContent';

/** A request and its response at the default latency, with a margin of one step. */
export const ROUND_TRIP = 30;

interface StartOptions {
  readonly transport?: FakeTransport;
  readonly random?: () => number;
  readonly mode?: SubmissionMode;
}

let submissions = 0;

export const startSession = <Content extends DocumentContent>(
  server: FakeServer,
  createContent: (onEdit: () => void) => Content,
  { transport = new FakeTransport(server), random = () => 1 }: StartOptions = {},
) => {
  const errors: unknown[] = [];
  const session = new DocumentSession({
    transport,
    createContent,
    createSubmissionId: () => `s${++submissions}`,
    onContentError: (error) => errors.push(error),
    random,
  });
  return { transport, session, content: session.content, errors };
};

export const startOrdered = (server: FakeServer, options?: StartOptions) =>
  startSession(server, (onEdit) => new OrderedContent(onEdit, options?.mode), options);
