export interface TextCompletion {
  source: string;
  caret: number;
}

/** Keeps a newline after the caret, since it separates commands from the message. */
export const completeBefore = (completed: string, afterCaret: string): TextCompletion => ({
  source: completed + afterCaret.replace(/^[^\S\n]+/, ''),
  caret: completed.length,
});
