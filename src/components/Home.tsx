import { useCallback, useEffect, useRef, useState } from "react";
import {
  FileUp,
  FolderInput,
  FileText,
  Trash2,
  Download,
  Loader2,
  WifiOff,
  ShieldCheck,
  Layers,
  PencilRuler,
  FileCheck2,
} from "lucide-react";
import type { Project, ProjectMeta } from "../types";
import {
  deleteProject,
  downloadBlob,
  formatBytes,
  getProject,
  listProjects,
  projectFromFile,
  projectToBlob,
  requestPersistence,
  safeFileName,
  saveProject,
} from "../lib/db";
import { loadPdf, readPageInfos, renderThumb } from "../lib/pdfjs";
import { uid } from "../lib/fields";
import { useToast } from "./Toast";

export default function Home({ onOpen }: { onOpen: (p: Project) => void }) {
  const [list, setList] = useState<ProjectMeta[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const pdfInput = useRef<HTMLInputElement>(null);
  const projInput = useRef<HTMLInputElement>(null);
  const [toastNode, toast] = useToast();

  const refresh = useCallback(async () => {
    try {
      setList(await listProjects());
    } catch (e) {
      console.error(e);
      setList([]);
      toast("Local storage is unavailable in this browser mode", "err");
    }
  }, [toast]);

  useEffect(() => {
    refresh();
    requestPersistence();
  }, [refresh]);

  const importPdf = async (file: File) => {
    if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) {
      toast("Please choose a PDF file", "err");
      return;
    }
    setBusy("Reading PDF…");
    try {
      const pdf = new Uint8Array(await file.arrayBuffer());
      const doc = await loadPdf(pdf);
      const pages = await readPageInfos(doc);
      let thumb: string | undefined;
      try {
        thumb = await renderThumb(doc);
      } catch {
        /* thumbnail is optional */
      }
      doc.destroy();
      const now = Date.now();
      const p: Project = {
        id: uid(),
        name: file.name.replace(/\.pdf$/i, "") || "Untitled form",
        createdAt: now,
        updatedAt: now,
        pdf,
        pages,
        fields: [],
      };
      await saveProject(p, thumb);
      onOpen(p);
    } catch (e) {
      console.error(e);
      const msg = (e as Error)?.message || String(e);
      toast(
        /password/i.test(msg)
          ? "This PDF is password protected and can't be opened."
          : `Could not read this PDF: ${msg}`,
        "err"
      );
      setBusy(null);
    }
  };

  const importProject = async (file: File) => {
    setBusy("Importing project…");
    try {
      const p = await projectFromFile(file);
      let thumb: string | undefined;
      try {
        const doc = await loadPdf(p.pdf);
        thumb = await renderThumb(doc);
        doc.destroy();
      } catch {
        /* ignore */
      }
      await saveProject(p, thumb);
      toast("Project imported");
      onOpen(p);
    } catch (e) {
      toast((e as Error)?.message || "Import failed", "err");
      setBusy(null);
    }
  };

  const open = async (id: string) => {
    setBusy("Opening project…");
    try {
      const p = await getProject(id);
      if (!p) throw new Error("Project not found");
      onOpen(p);
    } catch (e) {
      toast((e as Error).message, "err");
      setBusy(null);
    }
  };

  const remove = async (m: ProjectMeta) => {
    if (!window.confirm(`Delete “${m.name}”? This cannot be undone.`)) return;
    await deleteProject(m.id);
    refresh();
  };

  const exportOne = async (m: ProjectMeta) => {
    const p = await getProject(m.id);
    if (p) downloadBlob(projectToBlob(p), `${safeFileName(p.name)}.pfstudio`);
  };

  return (
    <div className="min-h-dvh bg-gradient-to-b from-slate-900 via-slate-900 to-indigo-950 text-white">
      <div className="mx-auto max-w-5xl px-4 pb-16 pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-6">
        <header className="flex items-center gap-3 py-4">
          <img src="./icon.svg" alt="" className="h-11 w-11 rounded-xl shadow-lg" />
          <div>
            <h1 className="text-xl font-bold tracking-tight">PDF Form Studio</h1>
            <p className="text-xs text-slate-400">Scanned PDF → fillable AcroForm · 100% in your browser</p>
          </div>
        </header>

        <section className="mt-4 grid gap-4 md:grid-cols-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              const f = e.dataTransfer.files?.[0];
              if (f) importPdf(f);
            }}
            className={`md:col-span-3 flex flex-col items-center justify-center rounded-3xl border-2 border-dashed p-8 text-center transition ${
              drag ? "border-indigo-400 bg-indigo-500/20" : "border-white/20 bg-white/5"
            }`}
          >
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-500 shadow-lg shadow-indigo-900/40">
              <FileUp size={30} />
            </div>
            <h2 className="text-lg font-semibold">Start a new form</h2>
            <p className="mt-1 max-w-sm text-sm text-slate-300">
              Choose a scanned or image-based PDF. Every page becomes a background you can place real form fields on.
            </p>
            <div className="mt-6 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <button
                onClick={() => pdfInput.current?.click()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-6 py-3.5 text-sm font-semibold shadow-lg transition hover:bg-indigo-400 active:bg-indigo-600"
              >
                <FileText size={18} /> Open PDF
              </button>
              <button
                onClick={() => projInput.current?.click()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-6 py-3.5 text-sm font-semibold transition hover:bg-white/20"
              >
                <FolderInput size={18} /> Import project file
              </button>
            </div>
            <p className="mt-4 hidden text-xs text-slate-400 md:block">…or drop a PDF here</p>
            <input
              ref={pdfInput}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) importPdf(f);
              }}
            />
            <input
              ref={projInput}
              type="file"
              accept=".pfstudio,.json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) importProject(f);
              }}
            />
          </div>

          <ul className="md:col-span-2 grid gap-3 text-sm">
            {[
              [PencilRuler, "Visual designer", "Text, checkbox, radio, dropdown, date, number & signature fields"],
              [Layers, "Real AcroForms", "Exports genuine interactive PDFs that open in any reader"],
              [ShieldCheck, "Private by design", "Nothing is uploaded – files stay on this device"],
              [WifiOff, "Works offline", "Installable & cached after the first load"],
            ].map(([I, t, d], i) => {
              const Icon = I as typeof FileCheck2;
              return (
                <li key={i} className="flex items-start gap-3 rounded-2xl bg-white/5 p-3.5 ring-1 ring-white/10">
                  <span className="flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300">
                    <Icon size={18} />
                  </span>
                  <span>
                    <span className="block font-semibold">{t as string}</span>
                    <span className="block text-xs text-slate-400">{d as string}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="mt-10">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-400">
            Your projects
          </h2>
          {list === null ? (
            <div className="flex items-center gap-2 text-sm text-slate-400">
              <Loader2 size={16} className="animate-spin" /> Loading…
            </div>
          ) : list.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/5 p-8 text-center text-sm text-slate-400">
              No saved projects yet. Projects are saved automatically on this device.
            </div>
          ) : (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((m) => (
                <li
                  key={m.id}
                  className="group overflow-hidden rounded-2xl bg-white text-slate-900 shadow-lg ring-1 ring-white/10"
                >
                  <button
                    onClick={() => open(m.id)}
                    className="flex w-full items-stretch gap-4 p-3 text-left transition hover:bg-indigo-50"
                  >
                    <div className="flex h-28 w-20 flex-none items-center justify-center overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200">
                      {m.thumb ? (
                        <img src={m.thumb} alt="" className="h-full w-full object-cover object-top" />
                      ) : (
                        <FileText className="text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 py-1">
                      <p className="truncate font-semibold">{m.name}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {m.pageCount} page{m.pageCount > 1 ? "s" : ""} · {m.fieldCount} field
                        {m.fieldCount === 1 ? "" : "s"} · {formatBytes(m.size)}
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        Edited {new Date(m.updatedAt).toLocaleString()}
                      </p>
                      <span className="mt-2 inline-block rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white">
                        Open
                      </span>
                    </div>
                  </button>
                  <div className="flex border-t border-slate-100 text-xs font-medium">
                    <button
                      onClick={() => exportOne(m)}
                      className="flex flex-1 items-center justify-center gap-1.5 py-2.5 text-slate-600 hover:bg-slate-50"
                    >
                      <Download size={14} /> Export file
                    </button>
                    <button
                      onClick={() => remove(m)}
                      className="flex flex-1 items-center justify-center gap-1.5 border-l border-slate-100 py-2.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 size={14} /> Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {busy && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm">
          <div className="flex items-center gap-3 rounded-2xl bg-white px-6 py-4 text-sm font-semibold text-slate-800 shadow-2xl">
            <Loader2 className="animate-spin text-indigo-600" /> {busy}
          </div>
        </div>
      )}
      {toastNode}
    </div>
  );
}
