import type { Field, PageInfo, Project, ProjectMeta } from "../types";
import { isNative, saveAndShareNative } from "./native";

const DB_NAME = "pdf-form-studio";
const FULL = "projects";
const META = "meta";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FULL))
        db.createObjectStore(FULL, { keyPath: "id" });
      if (!db.objectStoreNames.contains(META))
        db.createObjectStore(META, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error);
  });
}

export async function saveProject(p: Project, thumb?: string) {
  const db = await openDb();
  const tx = db.transaction([FULL, META], "readwrite");
  const metaStore = tx.objectStore(META);
  let prevThumb = thumb;
  if (!prevThumb) {
    const old = (await wrap(metaStore.get(p.id))) as ProjectMeta | undefined;
    prevThumb = old?.thumb;
  }
  const meta: ProjectMeta = {
    id: p.id,
    name: p.name,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    pageCount: p.pages.length,
    fieldCount: p.fields.length,
    size: p.pdf.byteLength,
    thumb: prevThumb,
  };
  tx.objectStore(FULL).put(p);
  metaStore.put(meta);
  await done(tx);
}

export async function getProject(id: string): Promise<Project | undefined> {
  const db = await openDb();
  return wrap(db.transaction(FULL).objectStore(FULL).get(id));
}

export async function listProjects(): Promise<ProjectMeta[]> {
  const db = await openDb();
  const all = (await wrap(
    db.transaction(META).objectStore(META).getAll()
  )) as ProjectMeta[];
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteProject(id: string) {
  const db = await openDb();
  const tx = db.transaction([FULL, META], "readwrite");
  tx.objectStore(FULL).delete(id);
  tx.objectStore(META).delete(id);
  await done(tx);
}

export function requestPersistence() {
  try {
    navigator.storage?.persist?.();
  } catch {
    /* ignore */
  }
}

// ---- project file import / export ------------------------------------------

function toB64(u8: Uint8Array) {
  let s = "";
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) {
    s += String.fromCharCode.apply(
      null,
      u8.subarray(i, i + CH) as unknown as number[]
    );
  }
  return btoa(s);
}

function fromB64(b64: string) {
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}

export function projectToBlob(p: Project): Blob {
  const payload = {
    format: "pdf-form-studio",
    version: 1,
    name: p.name,
    pages: p.pages,
    fields: p.fields,
    pdf: toB64(p.pdf),
  };
  return new Blob([JSON.stringify(payload)], { type: "application/json" });
}

export async function projectFromFile(file: File): Promise<Project> {
  const text = await file.text();
  const data = JSON.parse(text) as {
    format?: string;
    name?: string;
    pages?: PageInfo[];
    fields?: Field[];
    pdf?: string;
  };
  if (data.format !== "pdf-form-studio" || !data.pdf || !data.pages)
    throw new Error("This is not a PDF Form Studio project file.");
  const now = Date.now();
  return {
    id: Math.random().toString(36).slice(2) + now.toString(36),
    name: data.name || file.name.replace(/\.[^.]+$/, ""),
    createdAt: now,
    updatedAt: now,
    pdf: fromB64(data.pdf),
    pages: data.pages,
    fields: data.fields || [],
  };
}

// ---- misc helpers ------------------------------------------------------------

export function downloadBlob(blob: Blob, filename: string) {
  if (isNative()) {
    void saveAndShareNative(blob, filename).catch((e) => alert("Save failed: " + (e as Error).message));
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function safeFileName(name: string) {
  return (name || "form").replace(/[\\/:*?"<>|]+/g, "_").trim() || "form";
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
