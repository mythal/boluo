import {
  GRID_KINDS,
  GRID_MAP_STATE_MAX_BYTES,
  type GridKind,
  type GridMapRepair,
  MAX_MAP_SIZE,
  createGridMap,
  encodeGridMapBytes,
  isValidMapDimension,
  type ReadGridMapFile,
} from '@boluo/grid-map';
import { Button } from '@boluo/ui/Button';
import { ChoiceField, Field, FieldError } from '@boluo/ui/Field';
import { Select } from '@boluo/ui/Select';
import { TextInput } from '@boluo/ui/TextInput';
import { type FC, type ReactNode, type SubmitEvent, useId, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { encodeBase64 } from '../../documents/base64';
import { characterCount, DOCUMENT_TITLE_MAX_LENGTH } from '../../documents/metadata';
import { useCreateDocument } from '../../documents/useDocumentMutations';
import { TitleTooLong } from '../documents/TitleTooLong';
import { GridMapSize } from '../pane-grid-map/GridMapSize';

const SizeField: FC<{
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  invalid: boolean;
  sharedErrorId: string | undefined;
  disabled: boolean;
}> = ({ label, value, onChange, invalid, sharedErrorId, disabled }) => (
  <Field small className="w-20" label={label} invalid={invalid}>
    {(control) => (
      <TextInput
        {...control}
        small
        aria-describedby={sharedErrorId}
        type="number"
        min={1}
        max={MAX_MAP_SIZE}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="w-full"
      />
    )}
  </Field>
);

interface Props {
  spaceId: string;
  imported?: ReadGridMapFile;
  onCreated: (documentId: string) => void;
  onCancel: () => void;
}

const RepairMessage: FC<{ repair: GridMapRepair }> = ({ repair }) => {
  switch (repair) {
    case 'unknown-layer-kind':
      return (
        <FormattedMessage defaultMessage="Layers of an unknown kind became drafts, which only the GM sees." />
      );
    case 'added-layer':
      return (
        <FormattedMessage defaultMessage="A terrain layer was added, as no layer was visible to players." />
      );
    case 'misplaced-cells':
      return (
        <FormattedMessage defaultMessage="Broken runs were skipped, so some cells may be out of place." />
      );
    case 'cropped':
      return <FormattedMessage defaultMessage="Cells outside the map were dropped." />;
    case 'unreadable-cells':
      return <FormattedMessage defaultMessage="Unreadable cells were left empty." />;
    case 'colors':
      return <FormattedMessage defaultMessage="Invalid colors were removed." />;
    case 'layer-settings':
      return <FormattedMessage defaultMessage="Invalid layer settings were reset." />;
    case 'grid':
      return (
        <FormattedMessage defaultMessage="The grid type was missing, so a square grid was used." />
      );
    case 'log':
      return <FormattedMessage defaultMessage="Invalid history entries were removed." />;
  }
};

const parseSize = (value: string): number | null => {
  const size = Number(value);
  return isValidMapDimension(size) ? size : null;
};

export const CreateGridMapForm: FC<Props> = ({ spaceId, imported, onCreated, onCancel }) => {
  const sizeErrorId = useId();
  const createDocument = useCreateDocument(spaceId);
  const [name, setName] = useState(imported?.name ?? '');
  const [width, setWidth] = useState('30');
  const [height, setHeight] = useState('20');
  const [grid, setGrid] = useState<GridKind>('square');
  const [collaborative, setCollaborative] = useState(true);
  const [phase, setPhase] = useState<'idle' | 'creating' | 'failed' | 'too-large'>('idle');
  const isCreating = phase === 'creating';

  const normalizedName = name.trim();
  const nameTooLong = characterCount(normalizedName) > DOCUMENT_TITLE_MAX_LENGTH;
  const parsedWidth = imported != null ? imported.map.width : parseSize(width);
  const parsedHeight = imported != null ? imported.map.height : parseSize(height);
  const cannotSubmit =
    normalizedName === '' ||
    nameTooLong ||
    parsedWidth == null ||
    parsedHeight == null ||
    isCreating;

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (cannotSubmit) return;
    const map = imported?.map ?? createGridMap(parsedWidth, parsedHeight, grid);
    const bytes = encodeGridMapBytes(map);
    if (bytes.byteLength > GRID_MAP_STATE_MAX_BYTES) {
      setPhase('too-large');
      return;
    }
    setPhase('creating');
    const result = await createDocument(
      {
        kind: 'GRID_MAP',
        title: normalizedName,
        access: {
          accessPolicy: collaborative ? 'COLLABORATIVE' : 'PUBLIC',
          accessChannelId: null,
        },
        initialState: encodeBase64(bytes),
      },
      {
        kind: 'GRID_MAP',
        map: { grid: map.grid, width: map.width, height: map.height },
      },
    );
    if (result.isErr) {
      setPhase(result.err.code === 'PAYLOAD_TOO_LARGE' ? 'too-large' : 'failed');
      return;
    }
    setPhase('idle');
    onCreated(result.some.id);
  };

  const sizeInvalid = parsedWidth == null || parsedHeight == null;

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-2.5 pt-1">
      <h3 className="text-text-primary text-sm font-semibold">
        {imported != null ? (
          <FormattedMessage defaultMessage="Import map" />
        ) : (
          <FormattedMessage defaultMessage="New map" />
        )}
      </h3>

      <Field
        small
        label={<FormattedMessage defaultMessage="Map name" />}
        error={nameTooLong && <TitleTooLong />}
      >
        {(control) => (
          <TextInput
            {...control}
            small
            autoFocus
            value={name}
            disabled={isCreating}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !event.nativeEvent.isComposing && !isCreating) {
                event.preventDefault();
                onCancel();
              }
            }}
            className="w-full"
          />
        )}
      </Field>

      {imported != null ? (
        <span className="text-text-secondary text-sm">
          <GridMapSize map={imported.map} />
        </span>
      ) : (
        <>
          <div className="flex items-end gap-2">
            <SizeField
              label={<FormattedMessage defaultMessage="Width" />}
              value={width}
              onChange={setWidth}
              invalid={parsedWidth == null}
              sharedErrorId={sizeInvalid ? sizeErrorId : undefined}
              disabled={isCreating}
            />
            <SizeField
              label={<FormattedMessage defaultMessage="Height" />}
              value={height}
              onChange={setHeight}
              invalid={parsedHeight == null}
              sharedErrorId={sizeInvalid ? sizeErrorId : undefined}
              disabled={isCreating}
            />
            <Field small className="flex-1" label={<FormattedMessage defaultMessage="Grid" />}>
              {(control) => (
                <Select
                  {...control}
                  value={grid}
                  disabled={isCreating}
                  className="text-sm"
                  onChange={(event) =>
                    setGrid(GRID_KINDS.find((kind) => kind === event.target.value) ?? 'square')
                  }
                >
                  <option value="square">
                    <FormattedMessage defaultMessage="Square" />
                  </option>
                  <option value="hex">
                    <FormattedMessage defaultMessage="Pointy-top hex" />
                  </option>
                  <option value="flat-hex">
                    <FormattedMessage defaultMessage="Flat-top hex" />
                  </option>
                </Select>
              )}
            </Field>
          </div>
          {sizeInvalid && (
            <FieldError small id={sizeErrorId}>
              <FormattedMessage
                defaultMessage="Width and height must be between 1 and {max}."
                values={{ max: MAX_MAP_SIZE }}
              />
            </FieldError>
          )}
        </>
      )}

      {imported != null && imported.repairs.length > 0 && (
        <div className="border-state-warning-border bg-state-warning-bg text-state-warning-text rounded-sm border px-2 py-1.5 text-xs">
          <FormattedMessage defaultMessage="This file had problems, and Boluo fixed what it could. Check the map after importing." />
          <ul className="mt-1 list-disc pl-4">
            {imported.repairs.map((repair) => (
              <li key={repair}>
                <RepairMessage repair={repair} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <ChoiceField
        small
        className="select-none"
        label={<FormattedMessage defaultMessage="All members can edit" />}
      >
        {(control) => (
          <input
            {...control}
            type="checkbox"
            checked={collaborative}
            disabled={isCreating}
            onChange={(event) => setCollaborative(event.target.checked)}
          />
        )}
      </ChoiceField>

      {phase === 'failed' && (
        <FieldError small>
          <FormattedMessage defaultMessage="The map could not be created." />
        </FieldError>
      )}
      {phase === 'too-large' && (
        <FieldError small>
          <FormattedMessage defaultMessage="The map is too large to save." />
        </FieldError>
      )}

      <div className="flex justify-end gap-1.5">
        <Button small disabled={isCreating} onClick={onCancel}>
          <FormattedMessage defaultMessage="Cancel" />
        </Button>
        <Button small variant="primary" type="submit" disabled={cannotSubmit}>
          {imported != null ? (
            <FormattedMessage defaultMessage="Import" />
          ) : (
            <FormattedMessage defaultMessage="Create" />
          )}
        </Button>
      </div>
    </form>
  );
};
