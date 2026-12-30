import { FormattedMessage } from 'react-intl';
import { BackToHomepage } from './BackToHomepage';
import * as classes from './classes';

export const UnsupportedBrowser = ({ siteUrl }: { siteUrl?: string | undefined | null }) => {
  const chromeLink = (
    <a
      key="chromeLink"
      href="https://www.google.com/chrome/"
      target="_blank"
      rel="noreferrer"
      className={classes.link}
    >
      Chrome
    </a>
  );
  const firefoxLink = (
    <a
      key="firefoxLink"
      href="https://www.mozilla.org/firefox/"
      target="_blank"
      rel="noreferrer"
      className={classes.link}
    >
      Firefox
    </a>
  );
  const edgeLink = (
    <a
      key="edgeLink"
      href="https://www.microsoft.com/edge"
      target="_blank"
      rel="noreferrer"
      className={classes.link}
    >
      Edge
    </a>
  );
  return (
    <div className="max-w-md p-8">
      <h1 className="pb-4 text-xl">
        <FormattedMessage defaultMessage="Your browser is not supported" />
      </h1>
      <p className="py-2">
        <FormattedMessage defaultMessage="This application requires many modern features that are not supported by your browser." />
      </p>
      <p className="py-2">
        <FormattedMessage defaultMessage="On an iPhone or iPad, please upgrade iOS/iPadOS to version 16.4 or above." />
      </p>
      <p className="py-2">
        <FormattedMessage
          defaultMessage="On other devices, we recommend the latest version of {chromeLink}, {firefoxLink}, or {edgeLink}."
          values={{ chromeLink, firefoxLink, edgeLink }}
        />
      </p>

      {siteUrl && (
        <p className="py-4">
          <BackToHomepage url={siteUrl} />
        </p>
      )}
    </div>
  );
};
