import Edit from '@boluo/icons/Edit';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { type FC, type ReactNode, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useIntl } from 'react-intl';
import type { NoteImage } from '../image';
import type { EmbedSlot, EmbedSlots } from './embeds';

export type RenderImage = (image: NoteImage) => ReactNode;

interface Props {
  slots: EmbedSlots;
  renderImage: RenderImage;
  renderUpload: (id: string) => ReactNode;
  /** Null when nothing can be edited. */
  onEditImage: ((element: HTMLElement) => void) | null;
}

export const NoteEmbeds: FC<Props> = ({ slots, renderImage, renderUpload, onEditImage }) => {
  const intl = useIntl();
  const editLabel = intl.formatMessage({ defaultMessage: 'Edit image' });

  const renderEmbed = ({ embed, element }: EmbedSlot): ReactNode => {
    if (embed.type === 'Upload') return renderUpload(embed.id);
    return (
      <div className="relative w-fit max-w-full">
        {renderImage(embed.image)}
        {onEditImage && (
          <ButtonInline
            className="absolute top-1 right-1 h-8 w-8"
            title={editLabel}
            aria-label={editLabel}
            onClick={() => onEditImage(element)}
          >
            <Edit />
          </ButtonInline>
        )}
      </div>
    );
  };

  return useSyncExternalStore(slots.subscribe, slots.get, slots.get).map((slot) =>
    createPortal(renderEmbed(slot), slot.element, slot.key),
  );
};
