// Photos taken with no signal wait here (IndexedDB: too big for localStorage) until they're uploaded.
// The key is the photo's path in storage, so a waiting photo can be shown before it's sent.

const DB = 'smj-photos';
const STORE = 'photos';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
  });
}

export const putPhoto = (path: string, blob: Blob) => run('readwrite', (s) => s.put(blob, path)).then(() => undefined);
export const getPhoto = (path: string) => run<Blob | undefined>('readonly', (s) => s.get(path)).catch(() => undefined);
export const deletePhoto = (path: string) => run('readwrite', (s) => s.delete(path)).then(() => undefined).catch(() => undefined);
