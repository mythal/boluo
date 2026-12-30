import { parseModifiers } from '@boluo/interpreter';

/** What follows the commands. */
export const readMessage = (source: string): string => parseModifiers(source).rest.trimStart();

/** Commands can take the start of the message for their own, as in `.h` before `@bob; hi`. */
export const separateMessage = (source: string, message: string): string => {
  if (readMessage(source) === message || !source.endsWith(message)) return source;
  const commands = source.slice(0, source.length - message.length);
  const separated = `${commands.trimEnd()} \n${message}`;
  return readMessage(separated) === message ? separated : source;
};
