type DraftStore = 'pdf-drafts' | 'guest-attachments';
const MAX_DRAFT_AGE = 24 * 60 * 60 * 1000;

function withDraft<T>(store: DraftStore, mode: IDBTransactionMode, action: (table: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('mindscape-uploads', 2);
    open.onupgradeneeded = () => {
      for (const name of ['pdf-drafts', 'guest-attachments'] as const) {
        if (!open.result.objectStoreNames.contains(name)) {
          open.result.createObjectStore(name).createIndex('createdAt', 'createdAt');
        }
      }
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      try {
        const transaction = database.transaction(store, mode);
        const request = action(transaction.objectStore(store));
        transaction.oncomplete = () => { database.close(); resolve(request.result); };
        transaction.onabort = () => { database.close(); reject(transaction.error); };
      } catch (error) {
        database.close();
        reject(error);
      }
    };
  });
}

export async function writeSourceDraft(store: DraftStore, id: string, payload: object) {
  await withDraft(store, 'readwrite', table => {
    const now = Date.now();
    const expired = table.index('createdAt').openKeyCursor(IDBKeyRange.upperBound(now - MAX_DRAFT_AGE));
    expired.onsuccess = () => {
      const cursor = expired.result;
      if (!cursor) return;
      table.delete(cursor.primaryKey);
      cursor.continue();
    };
    return table.put({ ...payload, createdAt: now }, id);
  });
}

export async function readSourceDraft<T>(store: DraftStore, id: string): Promise<T | undefined> {
  const draft = await withDraft(store, 'readonly', table => table.get(id)) as (T & { createdAt: number }) | undefined;
  return draft && Date.now() - draft.createdAt <= MAX_DRAFT_AGE ? draft : undefined;
}

export async function deleteSourceDraft(store: DraftStore, id: string) {
  await withDraft(store, 'readwrite', table => table.delete(id));
}
