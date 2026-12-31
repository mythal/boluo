import type {
  Character,
  DocumentMetadata,
  EditCharacter,
  EditDocument,
  EditEntry,
  Entry,
  MoveEntry,
} from '@boluo/types/bindings';

export interface Put {
  '/characters/edit': { payload: EditCharacter; query: null; result: Character };
  '/documents/edit': { payload: EditDocument; query: null; result: DocumentMetadata };
  '/entries/edit': { payload: EditEntry; query: null; result: Entry };
  '/entries/move': { payload: MoveEntry; query: null; result: Entry };
}
