import * as decoding from 'lib0/decoding';
import * as Y from 'yjs';

const TEXT_NAME = 'content';
const MAX_CLOCK = 0x7fffffff;
const MAX_UPDATE_ITEMS = 50_000;

const formatError = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message ? `${error.name}: ${error.message}` : error.name;
  }
  if (typeof error === 'string') {
    return error;
  }
  return 'unknown error';
};

const readSafeVarUint = (decoder: decoding.Decoder): number => {
  let num = 0;
  let mult = 1;
  const arr = decoder.arr;
  const len = arr.length;
  for (let i = 0; i < 8; i++) {
    const byte = arr[decoder.pos++];
    if (byte === undefined) {
      throw new Error('unexpected end');
    }
    if (byte === 0 && i > 0) {
      throw new Error('non-canonical varint');
    }
    num += (byte & 0x7f) * mult;
    if (num > Number.MAX_SAFE_INTEGER) {
      throw new Error('varint out of range');
    }
    if (byte < 0x80 && decoder.pos <= len) {
      return num;
    }
    mult *= 128;
  }
  throw new Error('varint out of range');
};

const readCheckedString = (decoder: decoding.Decoder): string => {
  const len = readSafeVarUint(decoder);
  if (len > decoder.arr.length - decoder.pos) {
    throw new Error('unexpected end');
  }
  const bytes = decoder.arr.subarray(decoder.pos, decoder.pos + len);
  decoder.pos += len;
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
};

class NoteDecoder extends Y.UpdateDecoderV1 {
  private lastDsClock = 0;

  override readLeftID(): Y.ID {
    return Y.createID(readSafeVarUint(this.restDecoder), readSafeVarUint(this.restDecoder));
  }
  override readRightID(): Y.ID {
    return Y.createID(readSafeVarUint(this.restDecoder), readSafeVarUint(this.restDecoder));
  }
  override readClient(): number {
    const value = readSafeVarUint(this.restDecoder);
    if (!isSafeClient(value)) {
      throw new Error('invalid client');
    }
    return value;
  }
  override readLen(): number {
    return readSafeVarUint(this.restDecoder);
  }
  override readDsClock(): number {
    const value = readSafeVarUint(this.restDecoder);
    if (!isSafeClock(value)) {
      throw new Error('invalid delete range');
    }
    this.lastDsClock = value;
    return value;
  }
  override readDsLen(): number {
    const value = readSafeVarUint(this.restDecoder);
    if (!isSafeClock(value) || this.lastDsClock + value > MAX_CLOCK) {
      throw new Error('invalid delete range');
    }
    return value;
  }
  override readParentInfo(): boolean {
    return readSafeVarUint(this.restDecoder) === 1;
  }
  override readTypeRef(): never {
    throw new Error('non-text content');
  }
  override readString(): string {
    return readCheckedString(this.restDecoder);
  }
  override readKey(): string {
    return readCheckedString(this.restDecoder);
  }
  override readAny(): never {
    throw new Error('non-text content');
  }
  override readJSON(): never {
    throw new Error('non-text content');
  }
  override readBuf(): never {
    throw new Error('non-text content');
  }
}

const isSafeClock = (value: number): boolean =>
  Number.isSafeInteger(value) && value >= 0 && value <= MAX_CLOCK;

const isSafeClient = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;

const checkId = (id: Y.ID): void => {
  if (!isSafeClient(id.client) || !isSafeClock(id.clock)) {
    throw new Error('invalid id');
  }
};

interface InspectedUpdate {
  texts: string[];
  onlyDeletes: boolean;
}

const validateStruct = (
  struct: Y.AbstractStruct,
  texts: string[] | null,
  checkParentName: boolean,
): void => {
  checkId(struct.id);
  if (
    !Number.isSafeInteger(struct.length) ||
    struct.length < 0 ||
    struct.id.clock + struct.length > MAX_CLOCK
  ) {
    throw new Error('invalid struct length');
  }
  if (struct instanceof Y.GC || struct instanceof Y.Skip) {
    if (struct.length === 0) throw new Error('empty struct');
    return;
  }
  if (!(struct instanceof Y.Item)) {
    throw new Error('unsupported struct');
  }
  if (struct.parentSub !== null) {
    throw new Error('unexpected map entry');
  }
  if (struct.origin !== null) checkId(struct.origin);
  if (struct.rightOrigin !== null) checkId(struct.rightOrigin);
  const parent: unknown = struct.parent;
  if (
    checkParentName &&
    struct.origin === null &&
    struct.rightOrigin === null &&
    parent !== TEXT_NAME
  ) {
    throw new Error('unexpected root');
  }
  if (struct.content instanceof Y.ContentString) {
    if (struct.content.str.includes('\0')) {
      throw new Error('nul byte');
    }
    texts?.push(struct.content.str);
  } else if (!(struct.content instanceof Y.ContentDeleted)) {
    throw new Error('non-text content');
  }
};

/** Yjs itself ignores what follows an update. */
const decodeFully = <T>(decode: (Decoder: typeof NoteDecoder) => T): T => {
  let rest: decoding.Decoder | null = null;
  class TrackedNoteDecoder extends NoteDecoder {
    constructor(decoder: decoding.Decoder) {
      super(decoder);
      rest = decoder;
    }
  }
  const result = decode(TrackedNoteDecoder);
  if (rest === null || decoding.hasContent(rest)) {
    throw new Error('trailing bytes');
  }
  return result;
};

const inspectUpdate = (bytes: Uint8Array): InspectedUpdate => {
  const { structs, ds } = decodeFully((Decoder) => Y.decodeUpdateV2(bytes, Decoder));
  if (structs.length > MAX_UPDATE_ITEMS) {
    throw new Error('too many structs');
  }
  const texts: string[] = [];
  for (const struct of structs) {
    validateStruct(struct, texts, true);
  }
  let deleteItems = 0;
  for (const [client, items] of ds.clients) {
    if (!isSafeClient(client)) throw new Error('invalid delete client');
    deleteItems += items.length;
    if (deleteItems > MAX_UPDATE_ITEMS) throw new Error('too many delete items');
    for (const item of items) {
      if (!isSafeClock(item.clock) || !isSafeClock(item.len) || item.clock + item.len > MAX_CLOCK) {
        throw new Error('invalid delete range');
      }
    }
  }
  return {
    texts,
    onlyDeletes: structs.length === 0 && ds.clients.size > 0,
  };
};

const checkRootKeys = (doc: Y.Doc): void => {
  for (const key of doc.share.keys()) {
    if (key !== TEXT_NAME) throw new Error('unexpected root');
  }
};

/** Snapshots add up many updates, so they may exceed the limits of one. */
const applySnapshot = (doc: Y.Doc, bytes: Uint8Array): void => {
  decodeFully((Decoder) => Y.applyUpdateV2(doc, bytes, undefined, Decoder));
  checkRootKeys(doc);
  for (const [client, structs] of doc.store.clients) {
    if (!isSafeClient(client)) throw new Error('invalid client');
    for (const struct of structs) {
      validateStruct(struct, null, false);
    }
  }
};

const loadStored = (
  doc: Y.Doc,
  snapshot: Uint8Array | null | undefined,
  updates: readonly Uint8Array[],
): void => {
  doc.transact(() => {
    if (snapshot != null) {
      applySnapshot(doc, snapshot);
    }
    for (const bytes of updates) {
      inspectUpdate(bytes);
      Y.applyUpdate(doc, bytes);
    }
  });
  checkRootKeys(doc);
};

export type ValidateResult = { ok: true; texts: string[] } | { ok: false; error: string };

export const validateUpdate = (bytes: Uint8Array): ValidateResult => {
  try {
    return { ok: true, texts: inspectUpdate(bytes).texts };
  } catch (error) {
    return { ok: false, error: formatError(error) };
  }
};

export type CompactResult =
  { ok: true; state: Uint8Array; text: string } | { ok: false; error: string };

export const compact = (
  snapshot: Uint8Array | null | undefined,
  updates: readonly Uint8Array[],
): CompactResult => {
  try {
    const doc = new Y.Doc();
    const text = doc.getText(TEXT_NAME);
    loadStored(doc, snapshot, updates);
    return {
      ok: true,
      state: Y.encodeStateAsUpdate(doc),
      text: text.toJSON(),
    };
  } catch (error) {
    return { ok: false, error: formatError(error) };
  }
};

export type PreviewAppendResult =
  | {
      ok: true;
      state: Uint8Array;
      text: string;
      beforeBytes: number;
      textShrank: boolean;
      onlyDeletes: boolean;
    }
  | { ok: false; stored: boolean; error: string };

export const previewAppend = (
  snapshot: Uint8Array | null | undefined,
  updates: readonly Uint8Array[],
  payload: Uint8Array,
): PreviewAppendResult => {
  const doc = new Y.Doc();
  const text = doc.getText(TEXT_NAME);
  try {
    loadStored(doc, snapshot, updates);
  } catch (error) {
    return { ok: false, stored: true, error: formatError(error) };
  }
  const beforeBytes = Y.encodeStateAsUpdate(doc).byteLength;
  const beforeLength = text.length;
  let onlyDeletes: boolean;
  try {
    const inspected = inspectUpdate(payload);
    onlyDeletes = inspected.onlyDeletes;
    Y.applyUpdate(doc, payload);
    checkRootKeys(doc);
  } catch (error) {
    return { ok: false, stored: false, error: formatError(error) };
  }
  return {
    ok: true,
    state: Y.encodeStateAsUpdate(doc),
    text: text.toJSON(),
    beforeBytes,
    textShrank: text.length < beforeLength,
    onlyDeletes,
  };
};

/** For the server tests, which need edits made by the real Yjs. Works like `Array.prototype.splice`. */
export const spliceText = (
  state: Uint8Array,
  clientId: number,
  index: number,
  deleteLength: number,
  insertion: string,
): { state: Uint8Array; update: Uint8Array } => {
  const doc = new Y.Doc();
  doc.clientID = clientId;
  const text = doc.getText(TEXT_NAME);
  if (state.byteLength > 0) Y.applyUpdate(doc, state);
  let update: Uint8Array = new Uint8Array([0, 0]);
  doc.on('update', (bytes: Uint8Array) => {
    update = bytes;
  });
  doc.transact(() => {
    const from = Math.min(index, text.length);
    const deleted = Math.min(deleteLength, text.length - from);
    if (deleted > 0) text.delete(from, deleted);
    if (insertion !== '') text.insert(from, insertion);
  });
  return { state: Y.encodeStateAsUpdate(doc), update };
};
