import type { NoteImage } from '@boluo/note';
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { defer, type Deferred, settle } from '../test-helpers/promises';
import { ImageUploads, type UploadRequest } from './image-uploads';

const file = (name: string) => new File([], name);

const setUp = () => {
  const requests: (UploadRequest & Deferred<string>)[] = [];
  const inserted: NoteImage[] = [];
  let holders = 0;
  const uploads = new ImageUploads({
    upload: (_noteKey, request) => {
      const settled = defer<string>();
      requests.push({ ...request, ...settled });
      return settled.promise;
    },
    hold: () => {
      holders += 1;
      return {
        insertImage: (_position, image) => inserted.push(image),
        release: () => (holders -= 1),
      };
    },
  });
  return { uploads, requests, inserted, countHolders: () => holders };
};

describe('ImageUploads', () => {
  test('goes on with the next image when one that hangs is cancelled', async () => {
    const { uploads, requests, inserted } = setUp();
    uploads.start('note', [file('stuck.png'), file('next.png')], 'End');
    await settle();
    uploads.cancel(uploads.of('note')[0]!.id);
    await settle();
    assert.equal(requests.length, 2);
    requests[1]?.resolve('next');
    await settle();
    assert.deepEqual(
      inserted.map(({ assetId }) => assetId),
      ['next'],
    );
  });

  test('inserts images in the order chosen and then lets go of the note', async () => {
    const { uploads, requests, inserted, countHolders } = setUp();
    uploads.start('note', [file('cave map.png'), file('image.png')], 'End');
    await settle();
    assert.equal(requests.length, 1);
    requests[0]?.onProgress(0.5);
    assert.deepEqual(uploads.of('note')[0]?.status, { type: 'Uploading', progress: 0.5 });
    const before = uploads.of('note');
    requests[0]?.onProgress(0.5001);
    assert.equal(uploads.of('note'), before);
    requests[0]?.resolve('first');
    await settle();
    requests[1]?.resolve('second');
    await settle();
    assert.deepEqual(inserted, [
      { assetId: 'first', description: 'cave map', width: null },
      { assetId: 'second', description: '', width: null },
    ]);
    assert.deepEqual(uploads.of('note'), []);
    assert.equal(countHolders(), 0);
  });

  test('keeps a failed upload for another try without holding up the next one', async () => {
    const { uploads, requests, inserted, countHolders } = setUp();
    uploads.start('note', [file('a.png'), file('b.png')], 'End');
    await settle();
    requests[0]?.reject(new Error('offline'));
    await settle();
    assert.equal(uploads.of('note')[0]?.status.type, 'Failed');
    assert.equal(countHolders(), 1);
    requests[1]?.resolve('b');
    await settle();
    assert.equal(uploads.isUploading, false);
    assert.equal(countHolders(), 0);

    const [failed] = uploads.of('note');
    assert.ok(failed);
    uploads.retry(failed.id);
    // As with a double click.
    uploads.retry(failed.id);
    assert.equal(uploads.isUploading, true);
    assert.equal(countHolders(), 1);
    await settle();
    requests[2]?.resolve('a');
    await settle();
    assert.equal(countHolders(), 0);
    assert.deepEqual(
      inserted.map(({ assetId }) => assetId),
      ['b', 'a'],
    );
  });

  test('does not insert a canceled image, even if it was uploaded', async () => {
    const { uploads, requests, inserted, countHolders } = setUp();
    uploads.start('note', [file('a.png')], 'End');
    uploads.start('another', [file('b.png')], 'End');
    await settle();
    uploads.cancelNotes((key) => key === 'note');
    assert.equal(requests[0]?.signal.aborted, true);
    assert.equal(countHolders(), 1);
    requests[0]?.resolve('a');
    await settle();
    assert.deepEqual(inserted, []);
    assert.equal(uploads.of('another').length, 1);
    assert.equal(requests.length, 2);
  });
});
