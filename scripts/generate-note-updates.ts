#!/usr/bin/env node

// Writes updates made by the Yjs which the app uses, for the server tests to read.
// Run it again when Yjs is upgraded: `node --import tsx scripts/generate-note-updates.ts`.

import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as Y from 'yjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT = path.join(REPO_ROOT, 'crates/server/testdata/note-updates.json');

class Client {
  readonly doc = new Y.Doc();
  readonly text = this.doc.getText('content');

  private lastUpdate: Uint8Array | null = null;

  constructor(clientId: number) {
    this.doc.clientID = clientId;
    this.doc.on('update', (update: Uint8Array) => {
      this.lastUpdate = update;
    });
  }

  /** Returns the update which contains only this edit. */
  edit(change: (text: Y.Text) => void): Uint8Array {
    this.lastUpdate = null;
    this.doc.transact(() => change(this.text));
    if (this.lastUpdate == null) throw new Error('Nothing changed');
    return this.lastUpdate;
  }

  receive(...updates: Uint8Array[]): void {
    for (const update of updates) Y.applyUpdate(this.doc, update);
  }
}

interface Case {
  name: string;
  updates: Uint8Array[];
  text: string;
}

function chinese(): Case {
  const a = new Client(1);
  const updates = [
    a.edit((text) => text.insert(0, '银月城的旧渡口')),
    a.edit((text) => text.insert(7, '\n**注意。**雾很大')),
    a.edit((text) => text.delete(3, 2)),
  ];
  return { name: 'chinese', updates, text: a.text.toString() };
}

function emoji(): Case {
  const a = new Client(1);
  const updates = [
    a.edit((text) => text.insert(0, '🐉龙👨‍👩‍👧家')),
    // In UTF-16 units: right after the first emoji, which takes two of them.
    a.edit((text) => text.insert(2, '🔥')),
    a.edit((text) => text.delete(4, 1)),
  ];
  return { name: 'emoji', updates, text: a.text.toString() };
}

function concurrent(): Case {
  const a = new Client(1);
  const b = new Client(2);
  const base = a.edit((text) => text.insert(0, '同时修改 the same line'));
  b.receive(base);
  const updates = [
    base,
    a.edit((text) => text.insert(2, '【甲🙂】')),
    b.edit((text) => {
      text.insert(2, '【乙】');
      text.delete(0, 2);
    }),
    a.edit((text) => text.delete(text.length - 4, 4)),
  ];
  a.receive(...updates);
  b.receive(...updates);
  if (a.text.toString() !== b.text.toString()) throw new Error('The clients did not converge');
  return { name: 'concurrent', updates, text: a.text.toString() };
}

function outOfOrder(): Case {
  const a = new Client(1);
  const first = a.edit((text) => text.insert(0, '一'));
  const second = a.edit((text) => text.insert(1, '二'));
  const third = a.edit((text) => text.delete(0, 1));
  return { name: 'out of order', updates: [third, second, first], text: a.text.toString() };
}

const cases = [chinese(), emoji(), concurrent(), outOfOrder()].map(({ name, updates, text }) => ({
  name,
  updates: updates.map((update) => Buffer.from(update).toString('base64')),
  text,
}));

writeFileSync(OUTPUT, `${JSON.stringify(cases, null, 2)}\n`, 'utf8');
console.log(`Generated ${path.relative(REPO_ROOT, OUTPUT)} (${cases.length} cases).`);
