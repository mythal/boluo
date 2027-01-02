import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { paneHrefWithRoute } from '../href';
import { parseInternalPaneLink } from './internal-pane-link';
import { encodePaneToken } from './pane-specs';

const ORIGIN = 'https://boluo.example';
const SPACE = '11111111-1111-4111-8111-111111111111';
const OTHER_SPACE = '22222222-2222-4222-8222-222222222222';
const DOC = '33333333-3333-4333-8333-333333333333';

describe('parseInternalPaneLink', () => {
  test('recognizes same-origin single-pane links in the current space across m, s, and t', () => {
    const mapPane = { type: 'GRID_MAP', spaceId: SPACE, documentId: DOC } as const;
    const href = `${ORIGIN}/chat${paneHrefWithRoute(SPACE, mapPane)}`;
    assert.deepEqual(parseInternalPaneLink(href, ORIGIN, SPACE), mapPane);

    const notePane = { type: 'NOTE', spaceId: SPACE, documentId: DOC } as const;
    const token = encodePaneToken(notePane, SPACE);
    assert.deepEqual(
      parseInternalPaneLink(`${ORIGIN}/chat#route=${SPACE}&s=${token}`, ORIGIN, SPACE),
      notePane,
    );
    assert.deepEqual(
      parseInternalPaneLink(`${ORIGIN}/chat#route=${SPACE}&t=${token}`, ORIGIN, SPACE),
      notePane,
    );
  });

  test('recognizes boluo.chat and boluochat.com mirror origins including subdomains', () => {
    const mapPane = { type: 'GRID_MAP', spaceId: SPACE, documentId: DOC } as const;
    const hash = paneHrefWithRoute(SPACE, mapPane);

    assert.deepEqual(
      parseInternalPaneLink(`https://boluo.chat/${hash}`, 'https://boluochat.com', SPACE),
      mapPane,
    );
    assert.deepEqual(
      parseInternalPaneLink(`https://boluochat.com/${hash}`, 'https://boluo.chat', SPACE),
      mapPane,
    );
    assert.deepEqual(
      parseInternalPaneLink(`https://app.boluo.chat/${hash}`, 'https://app.boluochat.com', SPACE),
      mapPane,
    );
    assert.deepEqual(
      parseInternalPaneLink(`https://app.boluochat.com/${hash}`, 'https://app.boluo.chat', SPACE),
      mapPane,
    );

    // Reject lookalike domains, subdomain mismatches, and protocol/port mismatches.
    assert.equal(
      parseInternalPaneLink(`https://evilboluo.chat/${hash}`, 'https://boluochat.com', SPACE),
      null,
    );
    assert.equal(
      parseInternalPaneLink(`https://evilboluochat.com/${hash}`, 'https://boluo.chat', SPACE),
      null,
    );
    assert.equal(
      parseInternalPaneLink(`https://app.boluo.chat/${hash}`, 'https://boluochat.com', SPACE),
      null,
    );
    assert.equal(
      parseInternalPaneLink(`http://boluo.chat/${hash}`, 'https://boluochat.com', SPACE),
      null,
    );
  });

  test('rejects different origin, different space, multi-pane, and invalid links', () => {
    const mapPane = { type: 'GRID_MAP', spaceId: SPACE, documentId: DOC } as const;
    const href = `${ORIGIN}/chat${paneHrefWithRoute(SPACE, mapPane)}`;

    assert.equal(parseInternalPaneLink(href, 'https://other.example', SPACE), null);
    assert.equal(parseInternalPaneLink(href, ORIGIN, OTHER_SPACE), null);
    assert.equal(parseInternalPaneLink(href, ORIGIN, undefined), null);

    const token = encodePaneToken(mapPane, SPACE);
    assert.equal(
      parseInternalPaneLink(`${ORIGIN}/chat#route=${SPACE}&m=${token}&s=${token}`, ORIGIN, SPACE),
      null,
    );
    assert.equal(
      parseInternalPaneLink(`${ORIGIN}/chat#route=${SPACE}&m=${token}&mb=${token}`, ORIGIN, SPACE),
      null,
    );
    assert.equal(
      parseInternalPaneLink(`${ORIGIN}/chat#route=${SPACE}&t=${token}..${token}`, ORIGIN, SPACE),
      null,
    );
    assert.equal(parseInternalPaneLink('not a url', ORIGIN, SPACE), null);
    assert.equal(
      parseInternalPaneLink(`${ORIGIN}/chat#route=${SPACE}&m=invalid`, ORIGIN, SPACE),
      null,
    );
  });
});
