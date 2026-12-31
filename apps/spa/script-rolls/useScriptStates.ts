import type { ScriptNode } from '@boluo/interpreter';
import { PENDING, type ScriptOutcomes, type ScriptState } from '@boluo/ui/entities/script-outcome';
import { atom, useAtomValue } from 'jotai';
import { useEffect, useMemo } from 'react';
import { retryScript, runKey, scriptStateAtom, startScript } from './script-runs';

const NO_STATES = atom<ReadonlyMap<string, ScriptState>>(new Map());

/** Runs the scripts of a message. `nodes` must stay the same array while the message does. */
export const useScriptStates = (
  spaceId: string | undefined,
  nodes: readonly ScriptNode[],
): ScriptOutcomes => {
  const statesAtom = useMemo(() => {
    if (spaceId === undefined || nodes.length === 0) return NO_STATES;
    const atoms = nodes.map((node) => [runKey(node), scriptStateAtom(spaceId, node)] as const);
    return atom((get) => new Map(atoms.map(([key, stateAtom]) => [key, get(stateAtom)])));
  }, [spaceId, nodes]);
  const states = useAtomValue(statesAtom);
  useEffect(() => {
    if (spaceId === undefined) return;
    for (const node of nodes) startScript(spaceId, node);
  }, [spaceId, nodes]);
  return useMemo(
    () => ({
      read: (node) => states.get(runKey(node)) ?? PENDING,
      retry: (node) => {
        if (spaceId !== undefined) void retryScript(spaceId, node);
      },
    }),
    [spaceId, states],
  );
};
