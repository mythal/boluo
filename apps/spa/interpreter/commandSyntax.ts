const COMMAND_PREFIX = /^\s*[.。][a-z]/i;
const EMBEDDED_EXPRESSION = /[{【｛]/;

export const hasCommandSyntax = (source: string): boolean =>
  COMMAND_PREFIX.test(source) || EMBEDDED_EXPRESSION.test(source);
