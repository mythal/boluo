/**
 * Belongs to the row instead of the name, which consecutive messages leave out. Takes the place of
 * `NameColon` in the IRC layout.
 */
export const MasterRule = () => (
  <div
    aria-hidden
    className="MasterRule bg-text-secondary/35 irc:left-message-content irc:-ml-2.5 irc:inset-y-1.5 irc:w-0.5 irc:rounded-full pointer-events-none absolute inset-y-0 left-0 w-0.75"
  />
);
