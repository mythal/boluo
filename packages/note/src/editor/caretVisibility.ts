import { type Extension } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';

/** The header of the pane fades out above the text. */
const SCROLL_MARGINS = { top: 20, bottom: 16 };

/** The keyboard of a phone opens only after the text was tapped, and may cover the caret. */
const followResize = ViewPlugin.define((view) => {
  const showCaret = () => {
    requestAnimationFrame(() => {
      if (!view.hasFocus) return;
      view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main) });
    });
  };
  window.addEventListener('resize', showCaret);
  window.visualViewport?.addEventListener('resize', showCaret);
  return {
    destroy() {
      window.removeEventListener('resize', showCaret);
      window.visualViewport?.removeEventListener('resize', showCaret);
    },
  };
});

export const caretVisibility: Extension = [
  EditorView.scrollMargins.of(() => SCROLL_MARGINS),
  followResize,
];
