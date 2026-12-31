import { type FC, useCallback } from 'react';
import { NoteEmbeds, type RenderImage } from './NoteEmbeds';
import { useNoteView } from './useNoteView';

export interface NoteTextProps {
  text: string;
  /** Names the text for screen readers. */
  label: string;
  renderImage: RenderImage;
  className?: string;
}

const renderNothing = () => null;

/** Shows a text that nobody edits, such as an old version, the way the editor does. */
export const NoteText: FC<NoteTextProps> = ({ text, label, renderImage, className }) => {
  const setup = useCallback(() => ({ text, extensions: [] }), [text]);
  const { slots, mount } = useNoteView(setup, {
    label,
    readOnly: true,
    isTouch: false,
    placeholder: '',
  });
  return (
    <>
      <div ref={mount} className={className} />
      <NoteEmbeds
        slots={slots}
        renderImage={renderImage}
        renderUpload={renderNothing}
        onEditImage={null}
      />
    </>
  );
};
