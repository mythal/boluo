const INTERACTIVE_TARGET_SELECTOR = 'button, a, input, select, textarea';

/**
 * Whether a pointer event landed on the element itself (not in a portal rendered
 * from it) and not on an interactive control inside it, e.g. for drag handles.
 */
export const isBackgroundEvent = (e: {
  target: EventTarget | null;
  currentTarget: EventTarget & Element;
}): boolean => {
  if (!(e.target instanceof Node) || !e.currentTarget.contains(e.target)) {
    return false;
  }
  const el = e.target instanceof Element ? e.target : e.target.parentElement;
  return !el?.closest(INTERACTIVE_TARGET_SELECTOR);
};

export const stopPropagation = <T extends { stopPropagation: () => void }>(e: T) => {
  e.stopPropagation();
};

export function getOS(): 'macOS' | 'iOS' | 'Windows' | 'Android' | 'Linux' | 'SSR' | null {
  if (typeof window === 'undefined') return 'SSR';
  const userAgent = window.navigator.userAgent.toLowerCase(),
    macosPlatforms = /(macintosh|macintel|macppc|mac68k|macos)/i,
    windowsPlatforms = /(win32|win64|windows|wince)/i,
    iosPlatforms = /(iphone|ipad|ipod)/i;
  let os: ReturnType<typeof getOS> = null;

  if (macosPlatforms.test(userAgent)) {
    // Fuck Apple
    // https://stackoverflow.com/a/57924983
    if (navigator.maxTouchPoints > 1) {
      os = 'iOS';
    } else {
      os = 'macOS';
    }
  } else if (iosPlatforms.test(userAgent)) {
    os = 'iOS';
  } else if (windowsPlatforms.test(userAgent)) {
    os = 'Windows';
  } else if (userAgent.includes('android')) {
    os = 'Android';
  } else if (!os && userAgent.includes('linux')) {
    os = 'Linux';
  }

  return os;
}

export function isApple(): boolean {
  const os = getOS();
  return os === 'macOS' || os === 'iOS';
}

export const isBrowserSupported = (): boolean => {
  const arrayPrototype = Array.prototype as unknown as {
    at?: unknown;
    findLast?: unknown;
  };
  return (
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('container-type', 'inline-size') &&
    CSS.supports('grid-template-rows', 'subgrid') &&
    typeof arrayPrototype.at === 'function' &&
    typeof arrayPrototype.findLast === 'function'
  );
};

/** Whether the page runs inside a frame, such as an Owlbear Rodeo extension popover. */
export const isEmbedded = () => {
  try {
    return window.self !== window.top;
  } catch {
    // Accessing `window.top` can throw in some sandboxed cross-origin frames.
    return true;
  }
};

export const isCrossOrigin = () => {
  const hostname = window.location.hostname;
  const localHosts = ['localhost', '127.0.0.1', '::1'];
  if (
    localHosts.includes(hostname) ||
    hostname.startsWith('192.168.') ||
    hostname.startsWith('10.')
  ) {
    return true;
  }
  const ends = ['.boluo-legacy.pages.dev', '.boluo-app.pages.dev', '.mythal.workers.dev'];
  if (ends.some((x) => hostname.endsWith(x))) {
    return true;
  }

  return false;
};
