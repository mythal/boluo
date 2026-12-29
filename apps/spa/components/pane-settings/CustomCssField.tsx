import { type FC, useId, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { Button } from '@boluo/ui/Button';
import { ChoiceField, FieldHint } from '@boluo/ui/Field';
import { TextArea } from '@boluo/ui/TextInput';
import { useMutateSettings } from '@boluo/hooks/useMutateSettings';
import type { Settings } from '@boluo/settings';
import { neverMind } from '@boluo/utils/function';
import { useSettings } from '../../hooks/useSettings';

const CssEditor: FC<{
  savedCss: string;
  isSaving: boolean;
  labelId: string;
  onSave: (css: string) => void;
}> = ({ savedCss, isSaving, labelId, onSave }) => {
  const helpId = useId();
  const [draft, setDraft] = useState(savedCss);
  const css = draft.trim();
  return (
    <div className="flex flex-col gap-2">
      <TextArea
        aria-labelledby={labelId}
        aria-describedby={helpId}
        className="min-h-32 w-full font-mono text-sm"
        spellCheck={false}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder="--color-surface-default: #f6f9f4; --color-pane-bg: #333;"
      />
      <div className="flex items-start justify-between gap-4">
        <FieldHint id={helpId}>
          <FormattedMessage
            defaultMessage="Write CSS variables or any CSS. See the <link>source</link> for the variables."
            values={{
              link: (chunks) => (
                <a
                  className="underline"
                  target="_blank"
                  href="https://github.com/mythal/boluo/blob/master/packages/tailwind-config/theme.tailwind.css"
                  rel="noreferrer"
                >
                  {chunks}
                </a>
              ),
            }}
          />
        </FieldHint>
        <Button
          className="shrink-0"
          onClick={() => onSave(css)}
          disabled={isSaving || css === savedCss}
        >
          <FormattedMessage defaultMessage="Apply" />
        </Button>
      </div>
    </div>
  );
};

export const CustomCssField: FC = () => {
  const settings = useSettings();
  const labelId = useId();
  const { trigger: updateSettings, isMutating } = useMutateSettings();
  const enabled = settings.customThemeEnabled ?? false;

  const update = (patch: Partial<Settings>) => {
    void updateSettings(patch, {
      optimisticData: (current) => ({ ...current, ...patch }),
    }).catch(neverMind);
  };

  return (
    <div className="flex flex-col gap-2">
      <ChoiceField
        label={
          <span id={labelId}>
            <FormattedMessage defaultMessage="Custom CSS" />
          </span>
        }
        hint={<FormattedMessage defaultMessage="Override the colors and styles of the theme." />}
      >
        {(control) => (
          <input
            type="checkbox"
            {...control}
            checked={enabled}
            onChange={(event) => update({ customThemeEnabled: event.target.checked })}
          />
        )}
      </ChoiceField>
      {enabled && (
        <CssEditor
          savedCss={settings.customThemeCss ?? ''}
          isSaving={isMutating}
          labelId={labelId}
          onSave={(customThemeCss) => update({ customThemeCss })}
        />
      )}
    </div>
  );
};
