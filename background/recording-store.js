// @ts-check

const RECORDING_DATABASE = 'smartpages-recordings';

/**
 * @typedef {{state: RecordingState, currentSession: Session | null, tabId: number | null, updatedAt: number}} RecordingSnapshot
 * @typedef {{index: number, screenshot: string}} RecordingScreenshot
 */
class RecordingStore {
  /** @returns {Promise<RecordingSnapshot | undefined>} */
  async load() {
    return this._transaction('readonly', (state, screenshots) => {
      const snapshot = state.get(RECORDING_STORAGE_KEY);
      const images = screenshots.getAll();
      return () => {
        const saved = /** @type {RecordingSnapshot | undefined} */ (snapshot.result);
        for (const { index, screenshot } of /** @type {RecordingScreenshot[]} */ (images.result)) {
          const step = saved?.currentSession?.steps?.[index];
          if (step) step.screenshot = screenshot;
        }
        return saved;
      };
    });
  }

  /**
   * @param {RecordingSnapshot} snapshot
   * @param {RecordingScreenshot[]} images
   * @param {boolean} replaceScreenshots
   */
  async save(snapshot, images, replaceScreenshots) {
    await this._transaction('readwrite', (state, screenshots) => {
      if (replaceScreenshots) screenshots.clear();
      for (const image of images) screenshots.put(image, image.index);
      state.put(snapshot, RECORDING_STORAGE_KEY);
    });
  }

  /**
   * @template T
   * @param {IDBTransactionMode} mode
   * @param {(state: IDBObjectStore, screenshots: IDBObjectStore) => (() => T) | void} execute
   * @returns {Promise<T | undefined>}
   */
  async _transaction(mode, execute) {
    /** @type {IDBDatabase} */
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(RECORDING_DATABASE, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('state');
        request.result.createObjectStore('screenshots');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction(['state', 'screenshots'], mode);
        transaction.onabort = () => reject(transaction.error);
        try {
          const getResult = execute(transaction.objectStore('state'), transaction.objectStore('screenshots'));
          transaction.oncomplete = () => resolve(getResult ? getResult() : undefined);
        } catch (error) {
          transaction.abort();
          reject(error);
        }
      });
    } finally {
      db.close();
    }
  }
}
