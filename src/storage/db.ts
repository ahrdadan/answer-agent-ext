import type { AnswerPayload } from '../shared/types';
import { SkillExportBundleSchema, SkillSchema, type Skill } from '../skills/schema';

const DB_NAME = 'answer-agent-db';
const DB_VERSION = 1;
const STORE_SKILLS = 'skills';
const STORE_CACHE = 'answer_cache';

interface CachedAnswerEntry {
  key: string;
  answer: AnswerPayload;
  cachedAt: number;
  host?: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SKILLS)) {
        db.createObjectStore(STORE_SKILLS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CACHE)) {
        db.createObjectStore(STORE_CACHE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = fn(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => db.close();
      }),
  );
}

export async function getAllSkills(): Promise<Skill[]> {
  const rows = await runTx<unknown[]>(STORE_SKILLS, 'readonly', (s) => s.getAll());
  return rows
    .map((r) => SkillSchema.safeParse(r))
    .filter((r): r is { success: true; data: Skill } => r.success)
    .map((r) => r.data);
}

export async function saveSkill(skill: Skill): Promise<void> {
  const parsed = SkillSchema.parse(skill);
  await runTx(STORE_SKILLS, 'readwrite', (s) => s.put(parsed));
}

export async function deleteSkill(id: string): Promise<void> {
  await runTx(STORE_SKILLS, 'readwrite', (s) => s.delete(id));
}

export async function deleteSkillsByHost(host: string): Promise<number> {
  const target = host.trim().toLowerCase();
  if (!target) return 0;
  const db = await openDb();
  return new Promise<number>((resolve, reject) => {
    const tx = db.transaction(STORE_SKILLS, 'readwrite');
    const store = tx.objectStore(STORE_SKILLS);
    const req = store.getAll();
    let deleted = 0;
    req.onsuccess = () => {
      const rows = (req.result as unknown[]) ?? [];
      for (const row of rows) {
        const parsed = SkillSchema.safeParse(row);
        if (parsed.success && parsed.data.match.host.toLowerCase() === target) {
          store.delete(parsed.data.id);
          deleted++;
        }
      }
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => {
      db.close();
      resolve(deleted);
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllSkills(): Promise<void> {
  await runTx(STORE_SKILLS, 'readwrite', (s) => s.clear());
}

export async function exportSkillsJson(): Promise<string> {
  const skills = await getAllSkills();
  return JSON.stringify(
    {
      version: 1,
      exportedAt: Date.now(),
      skills,
    },
    null,
    2,
  );
}

export async function importSkillsJson(jsonText: string): Promise<number> {
  const parsed = SkillExportBundleSchema.parse(JSON.parse(jsonText));
  for (const skill of parsed.skills) {
    await saveSkill(skill);
  }
  return parsed.skills.length;
}

export async function getCachedAnswer(key: string): Promise<AnswerPayload | null> {
  const entry = await runTx<CachedAnswerEntry | undefined>(STORE_CACHE, 'readonly', (s) =>
    s.get(key),
  );
  return entry?.answer ?? null;
}

export async function setCachedAnswer(
  key: string,
  answer: AnswerPayload,
  host?: string,
): Promise<void> {
  const entry: CachedAnswerEntry = {
    key,
    answer,
    cachedAt: Date.now(),
    ...(host ? { host: host.trim().toLowerCase() } : {}),
  };
  await runTx(STORE_CACHE, 'readwrite', (s) => s.put(entry));
}

export async function getAnswerCacheCount(host?: string): Promise<number> {
  const entries = await runTx<CachedAnswerEntry[]>(STORE_CACHE, 'readonly', (s) => s.getAll());
  if (!host) return entries.length;
  const target = host.trim().toLowerCase();
  return entries.filter((e) => e.host?.toLowerCase() === target).length;
}

export async function clearAnswerCacheByHost(host: string): Promise<number> {
  const target = host.trim().toLowerCase();
  if (!target) return 0;
  const db = await openDb();
  return new Promise<number>((resolve, reject) => {
    const tx = db.transaction(STORE_CACHE, 'readwrite');
    const store = tx.objectStore(STORE_CACHE);
    const req = store.getAll();
    let deleted = 0;
    req.onsuccess = () => {
      const entries = (req.result as CachedAnswerEntry[]) ?? [];
      for (const entry of entries) {
        if (entry.host?.toLowerCase() === target) {
          store.delete(entry.key);
          deleted++;
        }
      }
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => {
      db.close();
      resolve(deleted);
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAnswerCache(): Promise<void> {
  await runTx(STORE_CACHE, 'readwrite', (s) => s.clear());
}
