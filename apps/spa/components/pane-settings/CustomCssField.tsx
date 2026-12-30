import { type FC, useId, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { Button } from '@boluo/ui/Button';
import { ChoiceField, FieldHint } from '@boluo/ui/Field';
import { TextArea } from '@boluo/ui/TextInput';
import { useUpdateSettings } from '@boluo/hooks/useUpdateSettings';
import { useSettings } from '../../hooks/useSettings';

const CssEditor: FC<{
  savedCss: string;
  draft: string;
  onDraftChange: (draft: string) => void;
  isSaving: boolean;
  labelId: string;
  onSave: (css: string) => void;
}> = ({ savedCss, draft, onDraftChange, isSaving, labelId, onSave }) => {
  const helpId = useId();
  const css = draft.trim();
  return (
    <div className="flex flex-col gap-2">
      <TextArea
        aria-labelledby={labelId}
        aria-describedby={helpId}
        className="min-h-32 w-full font-mono text-sm"
        spellCheck={false}
        value={draft}
        onChange={(event) => onDraftChange(event.target.value)}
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
  const { updateSettings, isMutating } = useUpdateSettings();
  const enabled = settings.customThemeEnabled ?? false;
  const savedCss = settings.customThemeCss ?? '';
  // Kept here, as the editor goes away while custom CSS is turned off.
  const [draft, setDraft] = useState<string | null>(null);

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
            onChange={(event) => updateSettings({ customThemeEnabled: event.target.checked })}
          />
        )}
      </ChoiceField>
      {enabled && (
        <CssEditor
          savedCss={savedCss}
          draft={draft ?? savedCss}
          onDraftChange={setDraft}
          isSaving={isMutating}
          labelId={labelId}
          onSave={(customThemeCss) => updateSettings({ customThemeCss })}
        />
      )}
    </div>
  );
};
