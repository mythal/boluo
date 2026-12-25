import { Loading } from '@boluo/ui/Loading';
import { type FC, lazy, Suspense } from 'react';
import type { PresetEditorProps } from './PresetEditor';

// Most people only look at presets, and the editor brings all the templates along.
const PresetEditor = lazy(() =>
  import('./PresetEditor').then(({ PresetEditor }) => ({ default: PresetEditor })),
);

export const LazyPresetEditor: FC<PresetEditorProps> = (props) => (
  <Suspense fallback={<Loading />}>
    <PresetEditor {...props} />
  </Suspense>
);
