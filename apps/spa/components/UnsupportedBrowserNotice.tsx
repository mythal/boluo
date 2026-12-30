import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';
import { UnsupportedBrowser } from '@boluo/ui/UnsupportedBrowser';
import { isBrowserSupported } from '@boluo/utils/browser';

const NOTICE_ID = 'unsupported-browser';

const showNoticeScript = `if (!(${isBrowserSupported.toString()})()) {
  document.getElementById('${NOTICE_ID}').removeAttribute('hidden');
}`;

/**
 * Part of the exported HTML, since old browsers may fail to parse the bundles or apply the
 * stylesheet.
 */
export const UnsupportedBrowserNotice = () => {
  const { data: appSettings } = useQueryAppSettings();
  return (
    <>
      <div
        id={NOTICE_ID}
        hidden
        suppressHydrationWarning
        style={{
          position: 'fixed',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          zIndex: 9999,
          overflow: 'auto',
          padding: '1rem',
          fontFamily: 'sans-serif',
          color: '#222',
          background: '#fff',
        }}
      >
        <UnsupportedBrowser siteUrl={appSettings?.siteUrl} />
      </div>
      <script
        suppressHydrationWarning
        // eslint-disable-next-line @eslint-react/dom-no-dangerously-set-innerhtml -- no user input
        dangerouslySetInnerHTML={{ __html: showNoticeScript }}
      />
    </>
  );
};
