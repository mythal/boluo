import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { ChangeSet, applyCommand } from './command';
import { createGridMap, getCell, gridMapEquals } from './model';
import { createLayerCommand, resizeOffset } from './operations';
import { GridMapReplay } from './replay';
import {
  type MapStep,
  applyMapSteps,
  commandToSteps,
  encodeLogStep,
  encodeReplaceStep,
} from './steps';

describe('GridMapReplay', () => {
  test('steps forward and backward identically across all step kinds and masks GM view', () => {
    const initial = createGridMap(8, 8, 'square');
    const states = [initial];
    const updates: { seq: number; authorId: string | null; steps: MapStep[] }[] = [];

    const push = (steps: MapStep[]) => {
      const next = applyMapSteps(states.at(-1)!, steps);
      states.push(next);
      updates.push({ seq: 2 + updates.length, authorId: 'gm', steps });
    };

    const draft = createLayerCommand(states.at(-1)!, {
      kind: 'draft',
      name: { kind: 'custom', text: 'GM notes' },
    })!;
    push(commandToSteps(draft.command, states.at(-1)!));

    const cs1 = new ChangeSet(states.at(-1)!);
    cs1.set(draft.layerId, 1, 1, { text: 'Trap', badge: '!', fg: '#ff0000', bg: null });
    cs1.set('terrain', 2, 2, { text: 'Grass', badge: '', fg: null, bg: '#00ff00' });
    push(commandToSteps(cs1.toCommand('paint')!, states.at(-1)!));

    const mask = createLayerCommand(states.at(-1)!, {
      kind: 'mask',
      name: { kind: 'custom', text: 'Fog' },
      fillMask: true,
    })!;
    push(commandToSteps(mask.command, states.at(-1)!));

    push([
      encodeLogStep({
        id: 'log-1',
        at: 1000,
        actorId: 'gm',
        actorName: 'GM',
        action: { kind: 'gm-mode' },
      }),
    ]);

    const cur = states.at(-1)!;
    const { dx, dy } = resizeOffset(cur, 10, 10, { x: 'center', y: 'center' });
    push([{ type: 'resize', width: 10, height: 10, dx, dy }]);

    push([encodeReplaceStep(initial)]);

    const replay = new GridMapReplay(initial, 1);
    replay.appendUpdates(updates);

    for (let i = 1; i < states.length; i++) {
      assert.equal(replay.stepForward(), true);
      assert.equal(replay.currentSeq, 1 + i);
      assert.ok(gridMapEquals(replay.getMap({ gmMode: true }), states[i]!), `forward step ${i}`);
      if (i === 3) {
        const playerView = replay.getMap({ gmMode: false });
        assert.equal(
          playerView.layers.find((layer) => layer.id === draft.layerId),
          undefined,
        );
        assert.equal(getCell(playerView, 'terrain', 2, 2), null);
      }
    }
    assert.equal(replay.stepForward(), false);

    for (let i = states.length - 2; i >= 0; i--) {
      assert.equal(replay.stepBackward(), true);
      assert.equal(replay.currentSeq, 1 + i);
      assert.ok(gridMapEquals(replay.getMap({ gmMode: true }), states[i]!), `backward step ${i}`);
    }
    assert.equal(replay.stepBackward(), false);

    replay.seekTo(4);
    assert.ok(gridMapEquals(replay.getMap({ gmMode: true }), states[3]!));
    replay.seekTo(1);
    assert.ok(gridMapEquals(replay.getMap({ gmMode: true }), initial));
    assert.ok(gridMapEquals(applyCommand(initial, draft.command), states[1]!));
  });
});
