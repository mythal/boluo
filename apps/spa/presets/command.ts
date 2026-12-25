import { isPresetCommand } from '@boluo/interpreter';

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
