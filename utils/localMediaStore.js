/** Local assets shared by the editor and the offscreen recorder. */
const LATEST_RECORDED_GIF_KEY = 'latestRecordedGif';

const smartPagesLocalMedia = {
  get(key) { return this._request('readonly', store => store.get(key)); },
  set(key, value) { return this._request('readwrite', store => store.put(value, key)); },
  remove(key) { return this._request('readwrite', store => store.delete(key)); },

  async _request(mode, run) {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('smartpages-local-media', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('items');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction('items', mode);
        transaction.onabort = () => reject(transaction.error);
        const request = run(transaction.objectStore('items'));
        transaction.oncomplete = () => resolve(request.result);
      });
    } finally {
      db.close();
    }
  }
};
