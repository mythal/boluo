import { type ApiError, type User } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { parseHexColor } from '@boluo/color';
import { FieldHint } from '@boluo/ui/Field';
import { neverMind } from '@boluo/utils/function';
import { type FC, useEffect, useId, useRef, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { mutate } from 'swr';
import useSWRMutation from 'swr/mutation';
import { resolveUserColors } from '../../characters/color';
import { ColorEditor } from '../ColorEditor';
import { ColorEditorToggle } from '../ColorEditorToggle';
import { SettingsRow } from './SettingsLayout';

const TYPING_PAUSE_MS = 300;

export const EditDefaultColor: FC<{ currentUser: User }> = ({ currentUser }) => {
  const { id: userId, defaultColor } = currentUser;
  const editorId = useId();
  const [isOpen, setOpen] = useState(false);
  const colors = resolveUserColors(currentUser);

  const key = ['/users/query', null] as const;
  const { trigger } = useSWRMutation<User, ApiError, typeof key, string, User | null>(
    key,
    async (_, { arg: color }) =>
      (await post('/users/edit', null, { defaultColor: color })).unwrap(),
    {
      populateCache: (saved) => saved,
      revalidate: false,
      onSuccess: (saved) => void mutate(['/users/query', userId], saved, { revalidate: false }),
    },
  );

  const typingTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(typingTimer.current), []);

  const save = (color: string) => {
    window.clearTimeout(typingTimer.current);
    if (color === defaultColor) return;
    void trigger(color, {
      optimisticData: (current) => ({ ...(current ?? currentUser), defaultColor: color }),
    }).catch(neverMind);
  };
  const handleTextChange = (text: string) => {
    window.clearTimeout(typingTimer.current);
    const hex = parseHexColor(text.trim())?.toUpperCase();
    if (hex == null) return;
    typingTimer.current = window.setTimeout(() => save(hex), TYPING_PAUSE_MS);
  };

  return (
    <div className="flex flex-col gap-2">
      <SettingsRow label={<FormattedMessage defaultMessage="Name color" />}>
        {(control) => (
          <ColorEditorToggle
            {...control}
            editorId={editorId}
            name={currentUser.nickname}
            colors={colors}
            isOpen={isOpen}
            onToggle={() => setOpen(!isOpen)}
          />
        )}
      </SettingsRow>
      {isOpen && (
        <ColorEditor
          id={editorId}
          name={currentUser.nickname}
          color={defaultColor}
          colors={colors}
          onTextChange={handleTextChange}
          onSelectColor={save}
          hint={
            <FieldHint>
              <FormattedMessage defaultMessage="Also used by your characters that have no color of their own." />
            </FieldHint>
          }
        />
      )}
    </div>
  );
};
