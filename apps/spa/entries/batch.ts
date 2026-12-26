import type { Entry, EntryBatchOperation, EntryComponent } from '@boluo/api';

/** Removes the components, and each entry that has no others. */
export const buildRemoveOperations = (
  entries: ReadonlyArray<
    Pick<Entry, 'id'> & { components: Partial<Record<string, EntryComponent>> }
  >,
  componentTypes: readonly string[],
): EntryBatchOperation[] =>
  entries.map(({ id, components }) => ({
    type: 'Update',
    entryId: id,
    onEmpty: 'Delete',
    changes: componentTypes.flatMap((componentType) => {
      const component = components[componentType];
      return component
        ? [{ action: 'REMOVE' as const, componentType, expectedVersion: component.version }]
        : [];
    }),
  }));
