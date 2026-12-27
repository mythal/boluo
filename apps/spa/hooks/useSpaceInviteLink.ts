import { get } from '@boluo/api-browser';
import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';
import { unwrap } from '@boluo/utils/result';
import { useIntl } from 'react-intl';
import useSWR from 'swr';

/** Only space admins may read the link. */
export const useSpaceInviteLink = (spaceId: string): string | null => {
  const { locale } = useIntl();
  const { data: token } = useSWR(['/spaces/token' as const, spaceId], ([path, id]) =>
    get(path, { id }).then(unwrap),
  );
  const { data: appSettings, isLoading: isLoadingAppSettings } = useQueryAppSettings();
  if (!token || isLoadingAppSettings) return null;
  if (appSettings?.siteUrl) return `${appSettings.siteUrl}/space/invite/${spaceId}/${token}`;
  const base = appSettings?.appUrl || window.location.origin;
  return `${base}/${locale}#route=invite?spaceId=${spaceId}&token=${token}`;
};
