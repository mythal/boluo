import {
  type Command,
  GridMapAutosave,
  type GridMap,
  type MapLogEntry,
  type Saved,
} from '@boluo/grid-map';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useSWRConfig } from 'swr';
import { createUnloadWarning } from '../unload-warning';
import { type GridMapRef } from './ref';
import { gridMapSaver } from './transport';

export const useGridMapAutosave = (ref: GridMapRef, saved: Saved) => {
  const { mutate } = useSWRConfig();
  const [autosave] = useState(() => new GridMapAutosave(saved, gridMapSaver(ref, mutate)));
  const snapshot = useSyncExternalStore(autosave.subscribe, autosave.getSnapshot);
  const onCommand = useCallback((command: Command) => autosave.apply(command), [autosave]);
  const onLog = useCallback(
    (entry: MapLogEntry, immediate?: boolean) => autosave.recordLog(entry, immediate),
    [autosave],
  );
  const onReplace = useCallback((map: GridMap) => autosave.replace(map), [autosave]);

  useEffect(() => autosave.attach(), [autosave]);
  useEffect(() => autosave.receive(saved), [autosave, saved]);
  useEffect(() => {
    const warnBeforeUnload = createUnloadWarning();
    const updateWarning = () => warnBeforeUnload(autosave.getSnapshot().status !== 'saved');
    const unsubscribe = autosave.subscribe(updateWarning);
    updateWarning();
    return () => {
      unsubscribe();
      warnBeforeUnload(false);
    };
  }, [autosave]);

  return {
    ...snapshot,
    onCommand,
    onLog,
    onReplace,
    dismissOverwritten: () => autosave.dismissOverwritten(),
    readLocalMap: () => autosave.localMap,
  };
};
