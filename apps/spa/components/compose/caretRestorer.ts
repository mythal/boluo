import type { ComposeState } from '../../state/compose.reducer';

type Range = ComposeState['range'];

type TextArea = Pick<HTMLTextAreaElement, 'setSelectionRange'>;

export interface CaretRestorer {
  schedule: (textArea: TextArea) => void;
  cancel: () => void;
  isPending: () => boolean;
}

export const createCaretRestorer = (readRange: () => Range): CaretRestorer => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  return {
    schedule: (textArea) => {
      cancel();
      timer = setTimeout(() => {
        const [start, end] = readRange();
        textArea.setSelectionRange(start, end);
        timer = undefined;
      });
    },
    cancel,
    isPending: () => timer !== undefined,
  };
};
