import { PaneBox } from './PaneBox';

export const PaneEmpty = () => {
  return (
    <PaneBox header={null}>
      <div className="text-text-subtle flex h-full items-center justify-center text-lg select-none">
        ∅
      </div>
    </PaneBox>
  );
};
