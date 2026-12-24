import assert from 'node:assert/strict';
import test from 'node:test';
import type { Character, EntryComponentMatch } from '@boluo/api';
import { makeInitialComposeState } from '../../state/compose.reducer';
import { buildNextCharacterStageAction, inspectComposeForCharacter } from './hovercard-compose-st';

const makeCharacter = (id: string, key: string, aliases: string[] = []): Character =>
  ({ id, key, aliases, name: key, scopeId: `scope-${id}` }) as Character;

const makeCounterEntry = (
  id: string,
  key: string,
  value: number,
  aliases: string[] = [],
): EntryComponentMatch =>
  ({
    id,
    key,
    aliases,
    scopeId: 'scope-c1',
    displayName: key,
    componentType: 'core/counter',
    component: {
      payloadType: 'JSON',
      schemaVersion: 1,
      version: 'v1',
      data: { value },
    },
  }) as unknown as EntryComponentMatch;

test('inspects empty compose and stages default vs non-default character commands', () => {
  const hero = makeCharacter('hero', 'lin', ['l']);
  const goblin = makeCharacter('goblin', 'goblin-1', ['g1']);
  const entries = [makeCounterEntry('e-hp', 'hp', 10, ['生命'])];

  const empty = makeInitialComposeState();
  const inspHero = inspectComposeForCharacter({
    compose: empty,
    character: hero,
    channelCharacterId: hero.id,
    defaultInGame: true,
    characters: [hero, goblin],
    entries,
  });
  assert.equal(inspHero.kind, 'empty');

  const actionHero = buildNextCharacterStageAction({
    inspection: inspHero,
    character: hero,
    channelCharacterId: hero.id,
    defaultInGame: true,
    entries,
    entryId: 'e-hp',
    nextValue: 9,
    isDelta: true,
  });
  assert.deepEqual(actionHero, {
    source: '.st hp-1',
    stashDraft: false,
    ensureEmptyRestore: false,
  });

  const actionGoblin = buildNextCharacterStageAction({
    inspection: inspHero,
    character: goblin,
    channelCharacterId: hero.id,
    defaultInGame: true,
    entries,
    entryId: 'e-hp',
    nextValue: 9,
    isDelta: true,
  });
  assert.deepEqual(actionGoblin, {
    source: '.as @g1; .st hp-1',
    stashDraft: false,
    ensureEmptyRestore: true,
  });

  const actionOocChannel = buildNextCharacterStageAction({
    inspection: inspHero,
    character: hero,
    channelCharacterId: hero.id,
    defaultInGame: false,
    entries,
    entryId: 'e-hp',
    nextValue: 8,
    isDelta: true,
  });
  assert.deepEqual(actionOocChannel, {
    source: '.in .st hp-2',
    stashDraft: false,
    ensureEmptyRestore: true,
  });
});

test('two-way parses aliases, sequential deltas, set overrides, and clears when returning to base value', () => {
  const hero = makeCharacter('hero', 'lin');
  const entries = [makeCounterEntry('e-hp', 'hp', 10, ['生命']), makeCounterEntry('e-mp', 'mp', 5)];

  const compose = { ...makeInitialComposeState(), source: '.st 生命-2 生命+1 mp:8' };
  const insp = inspectComposeForCharacter({
    compose,
    character: hero,
    channelCharacterId: hero.id,
    defaultInGame: true,
    characters: [hero],
    entries,
  });
  assert.equal(insp.kind, 'matched-update');
  assert.equal(insp.stagedByEntryId.get('e-hp')?.nextValue, 9);
  assert.equal(insp.stagedByEntryId.get('e-mp')?.nextValue, 8);

  const stepBackMp = buildNextCharacterStageAction({
    inspection: insp,
    character: hero,
    channelCharacterId: hero.id,
    defaultInGame: true,
    entries,
    entryId: 'e-mp',
    nextValue: 7,
    isDelta: true,
  });
  assert.equal(stepBackMp.source, '.st 生命-1 mp:7');

  const clearMp = buildNextCharacterStageAction({
    inspection: insp,
    character: hero,
    channelCharacterId: hero.id,
    defaultInGame: true,
    entries,
    entryId: 'e-mp',
    nextValue: 5,
    isDelta: true,
  });
  assert.equal(clearMp.source, '.st 生命-1');

  const composeOnlyHp = { ...makeInitialComposeState(), source: '.st hp-1' };
  const inspOnlyHp = inspectComposeForCharacter({
    compose: composeOnlyHp,
    character: hero,
    channelCharacterId: hero.id,
    defaultInGame: true,
    characters: [hero],
    entries,
  });
  const clearAll = buildNextCharacterStageAction({
    inspection: inspOnlyHp,
    character: hero,
    channelCharacterId: hero.id,
    defaultInGame: true,
    entries,
    entryId: 'e-hp',
    nextValue: 10,
    isDelta: true,
  });
  assert.equal(clearAll.source, '');
});

test('preserves unknown assignments, matched prefixes, and flags stashed-draft notifications', () => {
  const hero = makeCharacter('hero', 'lin');
  const goblin = makeCharacter('goblin', 'goblin');
  const entries = [makeCounterEntry('e-hp', 'hp', 10)];

  const withExtra = { ...makeInitialComposeState(), source: '.as @goblin; .st hp-1 ghost+2' };
  const inspExtra = inspectComposeForCharacter({
    compose: withExtra,
    character: goblin,
    channelCharacterId: hero.id,
    defaultInGame: true,
    characters: [hero, goblin],
    entries,
  });
  const nextExtra = buildNextCharacterStageAction({
    inspection: inspExtra,
    character: goblin,
    channelCharacterId: hero.id,
    defaultInGame: true,
    entries,
    entryId: 'e-hp',
    nextValue: 8,
    isDelta: true,
  });
  assert.equal(nextExtra.source, '.as @goblin; .st hp-2 ghost+2');
  assert.equal(nextExtra.stashDraft, false);

  const prefixOnly = { ...makeInitialComposeState(), source: '.as @goblin; ' };
  const inspPrefix = inspectComposeForCharacter({
    compose: prefixOnly,
    character: goblin,
    channelCharacterId: hero.id,
    defaultInGame: true,
    characters: [hero, goblin],
    entries,
  });
  assert.equal(inspPrefix.kind, 'matched-prefix-or-invalid-st');
  assert.equal(
    buildNextCharacterStageAction({
      inspection: inspPrefix,
      character: goblin,
      channelCharacterId: hero.id,
      defaultInGame: true,
      entries,
      entryId: 'e-hp',
      nextValue: 9,
      isDelta: true,
    }).source,
    '.as @goblin; .st hp-1',
  );

  const textDraft = { ...makeInitialComposeState(), source: 'Hold on!' };
  const inspOther = inspectComposeForCharacter({
    compose: textDraft,
    character: hero,
    channelCharacterId: hero.id,
    defaultInGame: true,
    characters: [hero, goblin],
    entries,
  });
  assert.equal(inspOther.kind, 'other-draft');
  const stashPlan = buildNextCharacterStageAction({
    inspection: inspOther,
    character: goblin,
    channelCharacterId: hero.id,
    defaultInGame: true,
    entries,
    entryId: 'e-hp',
    nextValue: 9,
    isDelta: true,
  });
  assert.equal(stashPlan.stashDraft, true);

  const alreadyStashed = {
    ...makeInitialComposeState(),
    source: '.as @lin; .st hp-1',
    backup: textDraft,
  };
  const inspAlready = inspectComposeForCharacter({
    compose: alreadyStashed,
    character: goblin,
    channelCharacterId: hero.id,
    defaultInGame: true,
    characters: [hero, goblin],
    entries,
  });
  const switchCardPlan = buildNextCharacterStageAction({
    inspection: inspAlready,
    character: goblin,
    channelCharacterId: hero.id,
    defaultInGame: true,
    entries,
    entryId: 'e-hp',
    nextValue: 9,
    isDelta: true,
  });
  assert.equal(switchCardPlan.stashDraft, true);
});

test('preserves staged /max bounds when stepping values in the hovercard', () => {
  const hero = makeCharacter('hero', 'lin');
  const entries = [makeCounterEntry('e-hp', 'hp', 10)];

  const compose = { ...makeInitialComposeState(), source: '.st hp:11/15 mp:0/14' };
  const insp = inspectComposeForCharacter({
    compose,
    character: hero,
    channelCharacterId: hero.id,
    defaultInGame: true,
    characters: [hero],
    entries,
  });
  assert.equal(insp.kind, 'matched-update');
  const staged = insp.stagedByEntryId.get('e-hp');
  assert.equal(staged?.mode === 'set' ? staged.max : undefined, 15);

  const stepped = buildNextCharacterStageAction({
    inspection: insp,
    character: hero,
    channelCharacterId: hero.id,
    defaultInGame: true,
    entries,
    entryId: 'e-hp',
    nextValue: 10,
    isDelta: true,
  });
  assert.equal(stepped.source, '.st hp:10/15 mp:0/14');
});

test('leaves formulas in the compose box as an ordinary draft', () => {
  const hero = makeCharacter('hero', 'lin');
  const entries = [makeCounterEntry('e-hp', 'hp', 10)];
  for (const source of ['.st hp-1d6', '.st mp:3 hp=hp/2']) {
    const inspection = inspectComposeForCharacter({
      compose: { ...makeInitialComposeState(), source },
      character: hero,
      channelCharacterId: hero.id,
      defaultInGame: true,
      characters: [hero],
      entries,
    });
    assert.equal(inspection.kind, 'other-draft', source);
    const plan = buildNextCharacterStageAction({
      inspection,
      character: hero,
      channelCharacterId: hero.id,
      defaultInGame: true,
      entries,
      entryId: 'e-hp',
      nextValue: 9,
      isDelta: true,
    });
    assert.deepEqual([plan.source, plan.stashDraft], ['.st hp-1', true]);
  }
});
