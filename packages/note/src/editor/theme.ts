import { EditorView } from '@codemirror/view';

const NAME_FADE = 'note-remote-name-fade';

/** Not Tailwind classes, since those are in a CSS layer that the styles of CodeMirror win over. */
export const noteTheme = EditorView.theme({
  '&': { height: '100%', fontSize: '1rem', lineHeight: '1.625' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'inherit', lineHeight: 'inherit' },
  // Leaves room for the name above a cursor in the first line.
  '.cm-content': { padding: '1.25rem 0', caretColor: 'var(--color-text-primary)' },
  '.cm-line': { padding: '0 var(--note-padding-x, 1rem)' },
  '.cm-placeholder': { color: 'var(--color-text-muted)' },

  '.note-mark': { color: 'var(--color-text-muted)', fontWeight: 'normal' },
  '.cm-line.note-heading': { lineHeight: '1.375', fontWeight: 'bold', paddingTop: '0.6em' },
  '.cm-line.note-heading:first-child': { paddingTop: '0' },
  '.note-heading-1': { fontSize: '1.5em' },
  '.note-heading-2': { fontSize: '1.25em' },
  '.note-heading-3': { fontSize: '1.1em' },
  '.note-strong': { fontWeight: 'bold' },
  '.note-emphasis': { fontStyle: 'italic' },
  '.note-code': {
    fontFamily: 'var(--font-mono, monospace)',
    fontSize: '0.9em',
    padding: '0 0.25rem',
    border: '1px solid var(--color-border-default)',
    borderRadius: '0.125rem',
    background: 'var(--color-surface-muted)',
  },
  '.cm-line.note-list-item': {
    paddingLeft: 'calc(var(--note-padding-x, 1rem) + var(--note-list-gutter))',
    textIndent: 'calc(-1 * var(--note-list-gutter))',
  },
  '.note-list-marker': {
    minWidth: 'var(--note-list-gutter)',
    display: 'inline-block',
    textIndent: '0',
    textAlign: 'right',
    fontVariantNumeric: 'tabular-nums',
    color: 'var(--color-text-secondary)',
  },
  '.cm-line.note-quote': {
    color: 'var(--color-text-secondary)',
    backgroundImage: 'linear-gradient(var(--color-border-strong), var(--color-border-strong))',
    backgroundRepeat: 'no-repeat',
    backgroundSize: '0.2rem 100%',
    backgroundPosition: 'var(--note-padding-x, 1rem) 0',
    paddingLeft: 'calc(var(--note-padding-x, 1rem) + 1rem)',
  },
  '.cm-line.note-code-block': {
    fontFamily: 'var(--font-mono, monospace)',
    fontSize: '0.9em',
    textAutospace: 'no-autospace',
    margin: '0 var(--note-padding-x, 1rem)',
    padding: '0 0.75rem',
    background: 'var(--color-surface-muted)',
  },
  '.cm-line.note-code-block-first': { fontSize: '0.75em', borderRadius: '0.25rem 0.25rem 0 0' },
  '.cm-line.note-code-block-last': { fontSize: '0.75em', borderRadius: '0 0 0.25rem 0.25rem' },
  '.note-link': { color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '2px' },
  '.note-open-link': {
    display: 'inline-block',
    padding: '0 0.15em',
    color: 'var(--color-text-secondary)',
    cursor: 'pointer',
    '&:hover': { color: 'var(--color-text-primary)' },
    '& svg': { display: 'inline', verticalAlign: '-0.125em' },
  },
  // Without its source, the line would still be as high as text.
  '.note-hidden-image': { lineHeight: '0' },
  // As a block, it would leave an empty line below for the caret.
  '.note-embed': {
    display: 'inline-block',
    width: '100%',
    verticalAlign: 'top',
    textIndent: '0',
    lineHeight: '1.625',
    whiteSpace: 'normal',
    padding: '0.25rem 0',
  },

  '.note-remote-carets': { pointerEvents: 'none' },
  '.note-remote-selections': { opacity: '0.25' },
  '.note-remote-caret': { borderLeft: '2px solid', marginLeft: '-1px' },
  '.note-remote-name': {
    position: 'absolute',
    bottom: '100%',
    left: '-2px',
    maxWidth: '8rem',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    padding: '0 0.25rem',
    border: '2px solid',
    borderRadius: '0.25rem 0.25rem 0.25rem 0',
    background: 'var(--color-surface-default)',
    color: 'var(--color-text-primary)',
    fontSize: '0.75rem',
    lineHeight: '1.2',
    animation: `${NAME_FADE} 0.5s 3s forwards`,
  },
  '.note-remote-name-left': {
    left: 'auto',
    right: '0',
    borderRadius: '0.25rem 0.25rem 0 0.25rem',
  },
  [`@keyframes ${NAME_FADE}`]: { to: { opacity: '0' } },
});
