import type { ApiError, Space } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { useQuerySpace } from '@boluo/hooks/useQuerySpace';
import Trash from '@boluo/icons/Trash';
import type { Empty } from '@boluo/types';
import { Button } from '@boluo/ui/Button';
import { Field } from '@boluo/ui/Field';
import { TextInput } from '@boluo/ui/TextInput';
import { neverMind } from '@boluo/utils/function';
import { useSetAtom, useStore } from 'jotai';
import { type FC, type SubmitEvent, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { useSWRConfig } from 'swr';
import useSWRMutation, { type MutationFetcher } from 'swr/mutation';
import { usePaneClose } from '../../hooks/usePaneClose';
import { paneWorkspaceAtom, routeAtom } from '../../state/view.atoms';
import { ErrorDisplay } from '../ErrorDisplay';
import { PaneBox } from '../PaneBox';
import { usePreventModalDismiss } from '../pane/ModalPaneLayer';
import { PaneFailed } from '../pane-failed/PaneFailed';
import { PaneFooterBox } from '../PaneFooterBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { PaneLoading } from '../PaneLoading';

const deleteSpace: MutationFetcher<Space, [string, string], Empty> = async ([_, spaceId]) => {
  const result = await post('/spaces/delete', { id: spaceId }, {});
  return result.unwrap();
};

const PaneDeleteSpaceForm: FC<{ space: Space }> = ({ space }) => {
  const closePane = usePaneClose();
  const store = useStore();
  const setRoute = useSetAtom(routeAtom);
  const dispatch = useSetAtom(paneWorkspaceAtom);
  const { mutate } = useSWRConfig();
  const [confirmName, setConfirmName] = useState('');

  const isNameMatch = confirmName === space.name;

  const { trigger, isMutating, error } = useSWRMutation<Space, ApiError, [string, string], Empty>(
    ['/spaces/delete', space.id],
    deleteSpace,
    {
      onSuccess: () => {
        void mutate('/spaces/my');
        void mutate(['/spaces/query', space.id], undefined, { revalidate: false });
        const currentRoute = store.get(routeAtom);
        if (currentRoute.type === 'SPACE' && currentRoute.spaceId === space.id) {
          setRoute({ type: 'ROOT' });
        } else {
          dispatch({
            type: 'CLOSE_MATCHING',
            predicate: (pane) => 'spaceId' in pane && pane.spaceId === space.id,
          });
        }
      },
    },
  );
  usePreventModalDismiss(isMutating);

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isNameMatch || isMutating) return;
    void trigger({}).catch(neverMind);
  };

  return (
    <PaneBox
      header={
        <PaneHeaderBox icon={<Trash />}>
          <FormattedMessage defaultMessage="Delete Space" />
        </PaneHeaderBox>
      }
    >
      <form onSubmit={handleSubmit}>
        {error && (
          <div className="px-pane pt-2">
            <ErrorDisplay type="banner" error={error} />
          </div>
        )}
        <div className="p-pane flex flex-col gap-3 text-sm">
          <div>
            <FormattedMessage
              defaultMessage="Are you sure you want to delete {spaceName}?"
              values={{ spaceName: space.name }}
            />{' '}
            <span className="font-semibold">
              <FormattedMessage defaultMessage="This cannot be undone." />
            </span>
          </div>
          <Field
            small
            label={
              <FormattedMessage
                defaultMessage='Please type "{spaceName}" to confirm:'
                values={{ spaceName: space.name }}
              />
            }
          >
            {(control) => (
              <TextInput
                {...control}
                autoFocus
                value={confirmName}
                disabled={isMutating}
                placeholder={space.name}
                onChange={(event) => setConfirmName(event.target.value)}
              />
            )}
          </Field>
        </div>
        <PaneFooterBox>
          <Button type="button" onClick={closePane} disabled={isMutating}>
            <FormattedMessage defaultMessage="Cancel" />
          </Button>
          <Button type="submit" variant="danger" disabled={!isNameMatch || isMutating}>
            <FormattedMessage defaultMessage="Delete Space" />
          </Button>
        </PaneFooterBox>
      </form>
    </PaneBox>
  );
};

export const PaneDeleteSpace: FC<{ spaceId: string }> = ({ spaceId }) => {
  const { data: space, error } = useQuerySpace(spaceId);

  if (space) return <PaneDeleteSpaceForm space={space} />;
  if (error) {
    return (
      <PaneFailed
        code={error.code}
        title={<FormattedMessage defaultMessage="Failed to query the space" />}
      />
    );
  }
  return <PaneLoading />;
};

export default PaneDeleteSpace;
