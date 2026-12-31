/**
 * Makes the browser ask before the page is left. Turn it off when nothing would be lost, since a
 * `beforeunload` listener keeps some browsers from restoring the page from the back/forward cache.
 */
export const createUnloadWarning = (): ((isNeeded: boolean) => void) => {
  const warn = (event: BeforeUnloadEvent) => event.preventDefault();
  return (isNeeded) => {
    if (isNeeded) window.addEventListener('beforeunload', warn);
    else window.removeEventListener('beforeunload', warn);
  };
};
