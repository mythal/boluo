import { isPresetCommand, parseModifiers } from '@boluo/interpreter';

export const presetCommand = (name: string, args: readonly string[]) => {
  const call = [name, ...args].join(' ');
  const prefix = isPresetCommand(`.${call}`, name) ? '.' : '.r ';
  return { name: prefix + name, full: prefix + call };
};

export const presetCommandName = (name: string, params: readonly unknown[]): string =>
  presetCommand(
    name,
    params.map(() => '1'),
  ).name;

export const canStartPresetCommand = (source: string): boolean => {
  const { rest, isRoll, as } = parseModifiers(source);
  const hasIncompleteAs = as !== false && as.target === null;
  return rest.trim() === '' && !isRoll && !hasIncompleteAs;
};
