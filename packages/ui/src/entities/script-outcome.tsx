import { createContext, use } from 'react';
import type { ScriptNode, ScriptOutcome } from '@boluo/interpreter/script';

export type ScriptState = ScriptOutcome | { type: 'Pending' };

export interface ScriptOutcomes {
  read: (node: ScriptNode) => ScriptState;
  retry: (node: ScriptNode) => void;
}

export const PENDING: ScriptState = { type: 'Pending' };

export const scriptValue = (state: ScriptState): number =>
  state.type === 'Done' ? state.value : NaN;

export const ScriptOutcomesContext = createContext<ScriptOutcomes>({
  read: () => PENDING,
  retry: () => undefined,
});

export const useScriptOutcomes = (): ScriptOutcomes => use(ScriptOutcomesContext);
