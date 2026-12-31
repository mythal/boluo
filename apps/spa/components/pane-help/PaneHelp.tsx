import Dice from '@boluo/icons/Dice';
import HatGlasses from '@boluo/icons/HatGlasses';
import HelpCircle from '@boluo/icons/HelpCircle';
import MessageSquareText from '@boluo/icons/MessageSquareText';
import NotebookText from '@boluo/icons/NotebookText';
import { Button } from '@boluo/ui/Button';
import { type TabItem, TabList, TabPanel, Tabs, type TabsChangeSource } from '@boluo/ui/Tabs';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { type FC, useCallback, useEffect, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { devMode } from '../../state/dev.atoms';
import { helpBadgeSeenAtom, helpTabAtom, type HelpTabId } from '../../state/help.atoms';
import { routeAtom } from '../../state/view.atoms';
import { PaneBox } from '../PaneBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { HelpCharactersTab } from './HelpCharactersTab';
import { HelpChatTab } from './HelpChatTab';
import { HelpDiceTab } from './HelpDiceTab';
import { HelpNotesTab } from './HelpNotesTab';

const HELP_TABS: readonly TabItem<HelpTabId>[] = [
  { id: 'DICE', label: <FormattedMessage defaultMessage="Dice" />, icon: <Dice /> },
  { id: 'CHAT', label: <FormattedMessage defaultMessage="Chat" />, icon: <MessageSquareText /> },
  {
    id: 'CHARACTERS',
    label: <FormattedMessage defaultMessage="Characters" />,
    icon: <HatGlasses />,
  },
  { id: 'NOTES', label: <FormattedMessage defaultMessage="Notebook" />, icon: <NotebookText /> },
];

export const PaneHelp: FC = () => {
  const intl = useIntl();
  const dev = useAtomValue(devMode);
  const route = useAtomValue(routeAtom);
  const [tab, setTab] = useAtom(helpTabAtom);
  const markHelpSeen = useSetAtom(helpBadgeSeenAtom);
  const [crashOnRendering, setCrashOnRendering] = useState(false);

  useEffect(() => {
    markHelpSeen();
  }, [markHelpSeen]);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const skipNextScrollResetRef = useRef(false);

  const handleTabChange = useCallback(
    (next: HelpTabId, source?: TabsChangeSource) => {
      skipNextScrollResetRef.current = source === 'beforematch';
      setTab(next);
    },
    [setTab],
  );

  useEffect(() => {
    if (skipNextScrollResetRef.current) {
      skipNextScrollResetRef.current = false;
      return;
    }
    const scroller = scrollContainerRef.current;
    if (scroller && scroller.scrollTop > 0) {
      scroller.scrollTop = 0;
    }
  }, [tab]);

  if (crashOnRendering) {
    throw new Error('Crash on rendering');
  }

  const spaceId = route.type === 'SPACE' ? route.spaceId : null;

  return (
    <Tabs value={tab} onChange={handleTabChange}>
      <PaneBox
        scrollContainerRef={scrollContainerRef}
        header={
          <PaneHeaderBox
            icon={<HelpCircle />}
            subheader={
              <TabList
                items={HELP_TABS}
                inset="pane"
                aria-label={intl.formatMessage({ defaultMessage: 'Help topics' })}
              />
            }
          >
            <FormattedMessage defaultMessage="Help" />
          </PaneHeaderBox>
        }
      >
        <TabPanel value="DICE">
          <HelpDiceTab spaceId={spaceId} />
        </TabPanel>
        <TabPanel value="CHAT">
          <HelpChatTab />
        </TabPanel>
        <TabPanel value="CHARACTERS">
          <HelpCharactersTab spaceId={spaceId} />
        </TabPanel>
        <TabPanel value="NOTES">
          <HelpNotesTab spaceId={spaceId} />
        </TabPanel>

        {dev && (
          <div className="px-pane pb-pane flex gap-1">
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
      </PaneBox>
    </Tabs>
  );
};

export default PaneHelp;
