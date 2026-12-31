import assert from 'node:assert/strict';
import test, { beforeEach, describe } from 'node:test';
import { type DocumentContent } from './content';
import { installFakeClock } from './testing/fakeClock';
import {
  OrderedContent,
  compactOrdered,
  decodeOperations,
  replayOrdered,
} from './testing/orderedContent';
import { type SimulatedContent, below, simulate } from './testing/simulate';

const SEEDS = 15;

const makeOrdered = (mode: 'merge' | 'at-seq'): SimulatedContent<OrderedContent> => ({
  compact: compactOrdered,
  create: (onEdit) => new OrderedContent(onEdit, mode),
  edit: (content, token, random) => {
    if (random() < 0.3) content.edit({ type: 'rename', title: token });
    else content.edit({ type: 'insert', at: below(random, 20), item: token });
  },
  read: (content) => content.state,
  replay: (history) => replayOrdered(null, history),
  tokens: (history) =>
    history
      .flatMap(decodeOperations)
      .map((operation) => (operation.type === 'insert' ? operation.item : operation.title)),
});

describe('random simulation', () => {
  beforeEach(installFakeClock);

  const run = <Content extends DocumentContent>(name: string, kind: SimulatedContent<Content>) =>
    test(`${name} clients converge without losing or repeating edits`, async () => {
      let resets = 0;
      for (let seed = 1; seed <= SEEDS; seed++) {
        try {
          resets += await simulate(kind, seed);
        } catch (error) {
          throw new Error(`Seed ${seed} failed`, { cause: error });
        }
      }
      assert.ok(resets > 0, 'no client had to open the document again');
    });

  run('ordered (merge)', makeOrdered('merge'));
  run('ordered (at-seq)', makeOrdered('at-seq'));
});
