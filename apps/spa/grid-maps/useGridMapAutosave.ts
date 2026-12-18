import {
  type Command,
  GridMapAutosave,
  type GridMap,
  type MapLogEntry,
  type Saved,
} from '@boluo/grid-map';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useSWRConfig } from 'swr';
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
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    const updateListener = () => {
      if (autosave.getSnapshot().status === 'saved') {
        window.removeEventListener('beforeunload', warn);
      } else {
        window.addEventListener('beforeunload', warn);
      }
    };
    // Listen only while edits are unsaved: a `beforeunload` listener keeps some browsers from
    // restoring the page from the back/forward cache.
    const unsubscribe = autosave.subscribe(updateListener);
    updateListener();
    return () => {
      unsubscribe();
      window.removeEventListener('beforeunload', warn);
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
