import {
  GRID_MAP_FILE_EXTENSION,
  GridMapFileError,
  type GridMapFileProblem,
  type ReadGridMapFile,
  readGridMapFile,
} from '@boluo/grid-map';
import Upload from '@boluo/icons/Upload';
import { Button } from '@boluo/ui/Button';
import { type FC, useRef, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { normalizeEntryDisplayName } from '../../entries/metadata';
import { captureException } from '../../error';

const ProblemMessage: FC<{ problem: GridMapFileProblem | 'unexpected' }> = ({ problem }) => {
  switch (problem === 'unexpected' ? problem : problem.kind) {
    case 'not-a-map':
      return <FormattedMessage defaultMessage="This file is not a Boluo map." />;
    case 'newer-version':
      return (
        <FormattedMessage defaultMessage="This map comes from a newer version of Boluo. Reload the page to update." />
      );
    case 'too-large':
      return <FormattedMessage defaultMessage="This file is too large." />;
    case 'invalid-map':
      return <FormattedMessage defaultMessage="The map data in this file is damaged." />;
    case 'unexpected':
      return <FormattedMessage defaultMessage="The file could not be read." />;
  }
};

const withoutExtension = (fileName: string) =>
  fileName.endsWith(GRID_MAP_FILE_EXTENSION)
    ? fileName.slice(0, -GRID_MAP_FILE_EXTENSION.length)
    : fileName.replace(/\.[^.]*$/, '');

interface Props {
  onRead: (file: ReadGridMapFile) => void;
}

export const ImportGridMapButton: FC<Props> = ({ onRead }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<GridMapFileProblem | 'unexpected' | null>(null);

  const read = async (file: File) => {
    setReading(true);
    setProblem(null);
    try {
      const loaded = await readGridMapFile(file);
      const name = normalizeEntryDisplayName(loaded.name) || withoutExtension(file.name);
      onRead({ ...loaded, name });
    } catch (error) {
      if (error instanceof GridMapFileError) {
        setProblem(error.problem);
      } else {
        captureException(error);
        setProblem('unexpected');
      }
    } finally {
      setReading(false);
    }
  };

  return (
    <>
      <Button small disabled={reading} onClick={() => inputRef.current?.click()}>
        <Upload />
        <FormattedMessage defaultMessage="Import" />
      </Button>
      {/* No `accept`: phones grey out file types they do not know. */}
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file != null) void read(file);
        }}
      />
      {problem != null && (
        <span className="text-state-danger-text basis-full text-xs">
          <ProblemMessage problem={problem} />
        </span>
      )}
    </>
  );
};
