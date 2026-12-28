const COMMAND_PREFIX = /^\s*[.。][a-z]/i;
const EMBEDDED_EXPRESSION = /[{【｛]/;

/** Holds from the first letter of a command, while it is still incomplete. */
export const hasCommandSyntax = (source: string): boolean =>
  COMMAND_PREFIX.test(source) || EMBEDDED_EXPRESSION.test(source);
