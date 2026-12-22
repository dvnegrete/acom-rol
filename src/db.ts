import type { Person, AppConfig, MonthSchedule } from './types';

const DB_NAME = 'acom-rol-db';
const DB_VERSION = 1;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains('persons'))
        db.createObjectStore('persons', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('config'))
        db.createObjectStore('config', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('schedules'))
        db.createObjectStore('schedules', { keyPath: 'id' });
    };
    req.onsuccess = (e) => resolve((e.target as IDBOpenDBRequest).result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(storeName, mode);
    const s = t.objectStore(storeName);
    const r = fn(s);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** Sustituye todo el contenido en una sola transacción: se aplica completo o no cambia nada. */
export async function replaceAll(data: {
  persons: Person[];
  config: AppConfig | null;
  schedules: MonthSchedule[];
}): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(['persons', 'config', 'schedules'], 'readwrite');
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
    const persons = t.objectStore('persons');
    const config = t.objectStore('config');
    const schedules = t.objectStore('schedules');
    try {
      persons.clear();
      config.clear();
      schedules.clear();
      data.persons.forEach((p) => persons.put(p));
      if (data.config) config.put({ key: 'main', value: data.config });
      data.schedules.forEach((s) => schedules.put(s));
    } catch (e) {
      // put() lanza sin anular la transacción si un registro es inválido
      t.abort();
      reject(e);
    }
  });
}

export const personsDB = {
  getAll: () => tx<Person[]>('persons', 'readonly', (s) => s.getAll()),
  put: (p: Person) => tx<IDBValidKey>('persons', 'readwrite', (s) => s.put(p)),
  delete: (id: string) => tx<undefined>('persons', 'readwrite', (s) => s.delete(id)),
};

export const configDB = {
  get: async (): Promise<AppConfig | null> => {
    const row = await tx<{ key: string; value: AppConfig } | undefined>(
      'config',
      'readonly',
      (s) => s.get('main')
    );
    return row?.value ?? null;
  },
  put: (c: AppConfig) =>
    tx<IDBValidKey>('config', 'readwrite', (s) => s.put({ key: 'main', value: c })),
};

export const schedulesDB = {
  get: (id: string) => tx<MonthSchedule | undefined>('schedules', 'readonly', (s) => s.get(id)),
  getAll: () => tx<MonthSchedule[]>('schedules', 'readonly', (s) => s.getAll()),
  /** Programas guardados de los `count` meses anteriores al indicado. */
  getPrevious: async (year: number, month: number, count: number): Promise<MonthSchedule[]> => {
    const found = await Promise.all(
      Array.from({ length: count }, (_, i) => {
        const d = new Date(year, month - 2 - i, 1);
        return schedulesDB.get(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
      })
    );
    return found.filter((s) => s !== undefined);
  },
  put: (sch: MonthSchedule) => tx<IDBValidKey>('schedules', 'readwrite', (s) => s.put(sch)),
};
