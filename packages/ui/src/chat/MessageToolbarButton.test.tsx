import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MessageToolbarButton } from './MessageToolbarButton';

test('optimistic keeps button disabled even when disabled={false} is explicitly passed', () => {
  const html = renderToStaticMarkup(
    <MessageToolbarButton optimistic disabled={false}>
      Indent
    </MessageToolbarButton>,
  );
  assert.match(html, /\bdisabled=""/);
});

test('explicit disabled disables button when not optimistic', () => {
  const disabledHtml = renderToStaticMarkup(
    <MessageToolbarButton optimistic={false} disabled>
      Indent
    </MessageToolbarButton>,
  );
  const enabledHtml = renderToStaticMarkup(
    <MessageToolbarButton optimistic={false} disabled={false}>
      Indent
    </MessageToolbarButton>,
  );
  assert.match(disabledHtml, /\bdisabled=""/);
  assert.doesNotMatch(enabledHtml, /\bdisabled=""/);
});
