import HelpCircle from '@boluo/icons/HelpCircle';
import { useState, type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { DiceHelp } from './DiceHelp';
import { PaneBox } from './PaneBox';
import { PaneHeaderBox } from './PaneHeaderBox';
import { devMode } from '../state/dev.atoms';
import { routeAtom } from '../state/view.atoms';
import { useAtomValue } from 'jotai';
import { Button } from '@boluo/ui/Button';

export const PaneHelp: FC = () => {
  const dev = useAtomValue(devMode);
  const route = useAtomValue(routeAtom);
  const [crashOnRendering, setCrashOnRendering] = useState(false);
  if (crashOnRendering) {
    throw new Error('Crash on rendering');
  }
  return (
    <PaneBox
      header={
        <PaneHeaderBox icon={<HelpCircle />}>
          <FormattedMessage defaultMessage="Help" />
        </PaneHeaderBox>
      }
    >
      <div className="p-pane">
        <DiceHelp spaceId={route.type === 'SPACE' ? route.spaceId : null} />
        {dev && (
          <div className="mt-4 flex gap-1">
            <Button
              onClick={() => {
                throw new Error('Crash!');
              }}
            >
              Crash!
            </Button>
            <Button onClick={() => setCrashOnRendering(true)}>Crash on rendering</Button>
          </div>
        )}
      </div>
    </PaneBox>
  );
};

export default PaneHelp;
