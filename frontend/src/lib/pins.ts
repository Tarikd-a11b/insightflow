import type { ChartKind } from "./api";
import type { QueryResult } from "./data/types";

/**
 * Grafik panosu. Sabitlenen yanıt, sonuç satırlarıyla birlikte yalnızca bu tarayıcının IndexedDB'sinde
 * saklanır; hiçbir sunucuya gitmez. Pano açık veri setinin oturumuna aittir: sayfa açılınca ve veri seti
 * kapatılınca boşaltılır (bkz. Workspace), başka bir verinin eski analizleri panoda kalmaz.
 */

export interface Pin {
  id: string;
  createdAt: number;
  datasetName: string;
  question: string;
  /** Sonuçtan tarayıcıda kurulan cevap cümlesi (eski kayıtlarda yok). */
  answer?: string;
  explanation: string;
  sql: string;
  chart: ChartKind;
  result: QueryResult;
  /** Kullanıcı onayıyla üretilmiş yönetici özeti (varsa). */
  summary?: string;
  /** Otomatik pano kartı: pano yeniden kurulunca eskisinin yerine geçer. */
  auto?: boolean;
}

const DB_NAME = "insightflow";
const STORE = "pins";
const VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
    });
  }
  return dbPromise;
}

function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }),
  );
}

type Listener = () => void;
const listeners = new Set<Listener>();
const notify = () => listeners.forEach((l) => l());

export const pinStore = {
  async list(): Promise<Pin[]> {
    const all = await run<Pin[]>("readonly", (s) => s.getAll() as IDBRequest<Pin[]>);
    return all.sort((a, b) => b.createdAt - a.createdAt);
  },
  async add(pin: Omit<Pin, "id" | "createdAt">): Promise<Pin> {
    const full: Pin = { ...pin, id: crypto.randomUUID(), createdAt: Date.now() };
    await run("readwrite", (s) => s.put(full));
    notify();
    return full;
  },
  async update(id: string, patch: Partial<Omit<Pin, "id" | "createdAt">>): Promise<void> {
    const current = await run<Pin | undefined>("readonly", (s) => s.get(id) as IDBRequest<Pin | undefined>);
    if (!current) return;
    await run("readwrite", (s) => s.put({ ...current, ...patch }));
    notify();
  },
  async remove(id: string): Promise<void> {
    await run("readwrite", (s) => s.delete(id));
    notify();
  },
  /** Otomatik pano kartlarını kaldırır; elle sabitlenenler kalır. */
  async removeAuto(): Promise<void> {
    const all = await run<Pin[]>("readonly", (s) => s.getAll() as IDBRequest<Pin[]>);
    const ids = all.filter((p) => p.auto).map((p) => p.id);
    if (!ids.length) return;
    await run("readwrite", (s) => {
      ids.slice(0, -1).forEach((id) => s.delete(id));
      return s.delete(ids[ids.length - 1]);
    });
    notify();
  },
  async clear(): Promise<void> {
    await run("readwrite", (s) => s.clear());
    notify();
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
