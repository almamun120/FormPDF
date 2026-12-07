import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceBetween,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceBetween,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Copy,
  Download,
  Eye,
  FileDown,
  FileJson,
  Grid3x3,
  List,
  Loader2,
  Maximize,
  MoveHorizontal,
  MoveVertical,
  PencilRuler,
  Printer,
  Redo2,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  SquareMousePointer,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
  ChevronDown,
} from "lucide-react";
import type { Field, FieldType, FieldValue, Project, Values } from "../types";
import { loadPdf, type PDFDoc } from "../lib/pdfjs";
import {
  FIELD_META,
  FIELD_ORDER,
  alignFields,
  clamp,
  createField,
  distributeFields,
  matchSize,
  nextName,
  uid,
  type AlignMode,
} from "../lib/fields";
import { buildPdf } from "../lib/exporter";
import { downloadBlob, projectToBlob, safeFileName, saveProject } from "../lib/db";
import { printPdfBytes } from "../lib/print";
import { isNative, saveAndShareNative } from "../lib/native";
import PageView, { gesture } from "./PageView";
import Properties from "./Properties";
import SignaturePad from "./SignaturePad";
import { FIELD_ICONS } from "./icons";
import { useToast } from "./Toast";

interface Props {
  project: Project;
  onExit: () => void;
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 5;

export default function Editor({ project, onExit }: Props) {
  const [name, setName] = useState(project.name);
  const [fields, setFields] = useState<Field[]>(project.fields);
  const fieldsRef = useRef(fields);
  const hist = useRef({ past: [] as Field[][], future: [] as Field[][], key: "", t: 0 });
  const [, force] = useState(0);

  const [doc, setDoc] = useState<PDFDoc | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [pageIdx, setPageIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  const [mode, setMode] = useState<"design" | "fill">("design");
  const [selected, setSelected] = useState<string[]>([]);
  const [multi, setMulti] = useState(false);
  const [snap, setSnap] = useState(false);
  const [values, setValues] = useState<Values>({});
  const [sheet, setSheet] = useState(false);
  const [tab, setTab] = useState<"props" | "fields">("props");
  const [busy, setBusy] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "dirty">("saved");
  const [signFor, setSignFor] = useState<Field | null>(null);
  const [toastNode, toast] = useToast();

  const scrollerRef = useRef<HTMLDivElement>(null);
  const pageElRef = useRef<HTMLDivElement>(null);

  const page = project.pages[pageIdx];
  const pageCount = project.pages.length;
  const selFields = useMemo(
    () => fields.filter((f) => selected.includes(f.id)),
    [fields, selected]
  );

  // ---- load pdf ------------------------------------------------------------------
  useEffect(() => {
    let alive = true;
    let d: PDFDoc | null = null;
    loadPdf(project.pdf)
      .then((x) => {
        d = x;
        if (alive) setDoc(x);
      })
      .catch((e) => alive && setLoadErr(String(e?.message || e)));
    return () => {
      alive = false;
      d?.destroy();
    };
  }, [project.pdf]);

  // ---- history -------------------------------------------------------------------
  const commit = useCallback((next: Field[], key?: string) => {
    const h = hist.current;
    const now = Date.now();
    if (!(key && h.key === key && now - h.t < 1200)) {
      h.past.push(fieldsRef.current);
      if (h.past.length > 150) h.past.shift();
    }
    h.future = [];
    h.key = key ?? "";
    h.t = now;
    fieldsRef.current = next;
    setFields(next);
  }, []);

  const live = useCallback((next: Field[]) => {
    fieldsRef.current = next;
    setFields(next);
  }, []);

  const beginGesture = useCallback(() => {
    const h = hist.current;
    h.past.push(fieldsRef.current);
    if (h.past.length > 150) h.past.shift();
    h.future = [];
    h.key = "";
  }, []);

  const pruneSelection = (next: Field[]) =>
    setSelected((s) => s.filter((id) => next.some((f) => f.id === id)));

  const undo = useCallback(() => {
    const h = hist.current;
    const prev = h.past.pop();
    if (!prev) return;
    h.future.push(fieldsRef.current);
    h.key = "";
    fieldsRef.current = prev;
    setFields(prev);
    pruneSelection(prev);
    force((n) => n + 1);
  }, []);

  const redo = useCallback(() => {
    const h = hist.current;
    const nxt = h.future.pop();
    if (!nxt) return;
    h.past.push(fieldsRef.current);
    h.key = "";
    fieldsRef.current = nxt;
    setFields(nxt);
    pruneSelection(nxt);
    force((n) => n + 1);
  }, []);

  // ---- autosave --------------------------------------------------------------------
  const saveNow = useCallback(async () => {
    setSaveState("saving");
    try {
      await saveProject({
        ...project,
        name,
        fields: fieldsRef.current,
        updatedAt: Date.now(),
      });
      setSaveState("saved");
    } catch (e) {
      console.error(e);
      setSaveState("dirty");
      toast("Could not save to local storage", "err");
    }
  }, [project, name, toast]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSaveState("dirty");
    const t = window.setTimeout(saveNow, 900);
    return () => window.clearTimeout(t);
  }, [fields, name, saveNow]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") saveNow();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", saveNow);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", saveNow);
    };
  }, [saveNow]);

  const exit = async () => {
    await saveNow();
    onExit();
  };

  // ---- zoom ----------------------------------------------------------------------------
  const applyZoom = useCallback(
    (z: number, ax: number, ay: number, cx: number, cy: number) => {
      z = clamp(z, MIN_ZOOM, MAX_ZOOM);
      zoomRef.current = z;
      flushSync(() => setZoom(z));
      const pe = pageElRef.current;
      const sc = scrollerRef.current;
      if (!pe || !sc) return;
      const r = pe.getBoundingClientRect();
      sc.scrollLeft += r.left + ax * z - cx;
      sc.scrollTop += r.top + ay * z - cy;
    },
    []
  );

  const zoomBy = useCallback(
    (factor: number) => {
      const sc = scrollerRef.current;
      const pe = pageElRef.current;
      if (!sc || !pe) return;
      const sr = sc.getBoundingClientRect();
      const pr = pe.getBoundingClientRect();
      const cx = sr.left + sr.width / 2;
      const cy = sr.top + sr.height / 2;
      const z = zoomRef.current;
      applyZoom(z * factor, (cx - pr.left) / z, (cy - pr.top) / z, cx, cy);
    },
    [applyZoom]
  );

  const fit = useCallback(() => {
    const sc = scrollerRef.current;
    if (!sc || !page) return;
    const z = clamp((sc.clientWidth - 32) / page.w, MIN_ZOOM, MAX_ZOOM);
    zoomRef.current = z;
    flushSync(() => setZoom(z));
    sc.scrollLeft = 0;
  }, [page]);

  useEffect(() => {
    if (doc) requestAnimationFrame(fit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);

  useEffect(() => {
    scrollerRef.current?.scrollTo({ top: 0, left: 0 });
    setSelected([]);
  }, [pageIdx]);

  // pinch + ctrl-wheel zoom
  useEffect(() => {
    const sc = scrollerRef.current;
    if (!sc) return;
    let st: { d: number; z: number; ax: number; ay: number } | null = null;
    const dist = (t: TouchList) =>
      Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const center = (t: TouchList) => ({
      x: (t[0].clientX + t[1].clientX) / 2,
      y: (t[0].clientY + t[1].clientY) / 2,
    });
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const pe = pageElRef.current;
      if (!pe) return;
      const c = center(e.touches);
      const pr = pe.getBoundingClientRect();
      const z = zoomRef.current;
      st = { d: dist(e.touches), z, ax: (c.x - pr.left) / z, ay: (c.y - pr.top) / z };
      gesture.pinching = true;
      sc.style.overflow = "hidden";
    };
    const move = (e: TouchEvent) => {
      if (!st || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      const c = center(e.touches);
      applyZoom((st.z * dist(e.touches)) / st.d, st.ax, st.ay, c.x, c.y);
    };
    const end = (e: TouchEvent) => {
      if (st && e.touches.length < 2) {
        st = null;
        gesture.pinching = false;
        sc.style.overflow = "";
      }
    };
    const wheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const pe = pageElRef.current;
      if (!pe) return;
      const pr = pe.getBoundingClientRect();
      const z = zoomRef.current;
      applyZoom(
        z * Math.exp(-e.deltaY * 0.0025),
        (e.clientX - pr.left) / z,
        (e.clientY - pr.top) / z,
        e.clientX,
        e.clientY
      );
    };
    sc.addEventListener("touchstart", start, { passive: true });
    sc.addEventListener("touchmove", move, { passive: false });
    sc.addEventListener("touchend", end);
    sc.addEventListener("touchcancel", end);
    sc.addEventListener("wheel", wheel, { passive: false });
    return () => {
      sc.removeEventListener("touchstart", start);
      sc.removeEventListener("touchmove", move);
      sc.removeEventListener("touchend", end);
      sc.removeEventListener("touchcancel", end);
      sc.removeEventListener("wheel", wheel);
      gesture.pinching = false;
    };
  }, [applyZoom]);

  // ---- field operations --------------------------------------------------------------
  const addField = useCallback(
    (type: FieldType, at?: { x: number; y: number }) => {
      const cur = fieldsRef.current;
      let cx: number, cy: number;
      if (at) {
        cx = at.x;
        cy = at.y;
      } else {
        const sc = scrollerRef.current;
        const pe = pageElRef.current;
        const z = zoomRef.current;
        if (sc && pe) {
          const sr = sc.getBoundingClientRect();
          const pr = pe.getBoundingClientRect();
          const vx = Math.max(sr.left, pr.left);
          const vx2 = Math.min(sr.right, pr.right);
          const vy = Math.max(sr.top, pr.top);
          const vy2 = Math.min(sr.bottom, pr.bottom);
          cx = ((vx + vx2) / 2 - pr.left) / z;
          cy = ((vy + vy2) / 2 - pr.top) / z;
        } else {
          cx = page.w / 2;
          cy = page.h / 2;
        }
      }
      const like =
        type === "radio"
          ? cur.find((f) => selected.includes(f.id) && f.type === "radio")
          : undefined;
      const f = createField(type, pageIdx, page, cx, cy, cur, like);
      // avoid exact stacking
      let guard = 0;
      while (
        guard++ < 20 &&
        cur.some((o) => o.page === pageIdx && Math.abs(o.x - f.x) < 3 && Math.abs(o.y - f.y) < 3)
      ) {
        f.x = clamp(f.x + 14, 0, page.w - f.w);
        f.y = clamp(f.y + 14, 0, page.h - f.h);
      }
      commit([...cur, f]);
      setSelected([f.id]);
      setMode("design");
    },
    [commit, page, pageIdx, selected]
  );

  const updateSelected = useCallback(
    (patch: Partial<Field>, key?: string) => {
      const cur = fieldsRef.current;
      const ids = selected;
      const byId = new Map(cur.map((f) => [f.id, f]));
      let next = cur.map((f) => {
        if (!ids.includes(f.id)) return f;
        return { ...f, ...patch };
      });
      // radio groups: rename whole group, keep one checked
      if (patch.name !== undefined) {
        const renames = new Map<string, string>();
        ids.forEach((id) => {
          const f = byId.get(id);
          if (f?.type === "radio") renames.set(f.name, patch.name!);
        });
        if (renames.size)
          next = next.map((f) =>
            f.type === "radio" && renames.has(f.name) && !ids.includes(f.id)
              ? { ...f, name: renames.get(f.name)! }
              : f
          );
      }
      if (patch.checked === true) {
        const checkedRadios = next.filter((f) => ids.includes(f.id) && f.type === "radio");
        next = next.map((f) =>
          f.type === "radio" &&
          !ids.includes(f.id) &&
          checkedRadios.some((r) => r.name === f.name)
            ? { ...f, checked: false }
            : f
        );
      }
      commit(next, key ? `${ids.join(",")}:${key}` : undefined);
    },
    [commit, selected]
  );

  const duplicate = useCallback(() => {
    const cur = fieldsRef.current;
    const src = cur.filter((f) => selected.includes(f.id));
    if (!src.length) return;
    const copies: Field[] = [];
    let all = [...cur];
    src.forEach((f) => {
      const c: Field = {
        ...f,
        id: uid(),
        x: clamp(f.x + 14, 0, page.w - f.w),
        y: clamp(f.y + 14, 0, page.h - f.h),
        options: [...f.options],
        checked: f.type === "radio" ? false : f.checked,
      };
      if (f.type === "radio") {
        const used = new Set(all.filter((o) => o.type === "radio" && o.name === f.name).map((o) => o.exportValue));
        let i = used.size + 1;
        while (used.has(`Choice${i}`)) i++;
        c.exportValue = `Choice${i}`;
      } else {
        c.name = nextName(FIELD_META[f.type].base, all);
        const base = f.name.replace(/_?\d+$/, "") || f.name;
        let n = 2;
        const names = new Set(all.map((o) => o.name));
        while (names.has(`${base}${n}`)) n++;
        c.name = `${base}${n}`;
      }
      all = [...all, c];
      copies.push(c);
    });
    commit(all);
    setSelected(copies.map((c) => c.id));
    toast(copies.length > 1 ? "Fields duplicated" : "Field duplicated");
  }, [commit, page, selected, toast]);

  const remove = useCallback(() => {
    if (!selected.length) return;
    commit(fieldsRef.current.filter((f) => !selected.includes(f.id)));
    setSelected([]);
  }, [commit, selected]);

  const applyAlign = (m: AlignMode) =>
    commit(alignFields(fieldsRef.current, selected, m, page));

  // keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable))
        return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (mode !== "design") {
        return;
      } else if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicate();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (selected.length) {
          e.preventDefault();
          remove();
        }
      } else if (e.key === "Escape") {
        setSelected([]);
      } else if (e.key.startsWith("Arrow") && selected.length) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        commit(
          fieldsRef.current.map((f) =>
            selected.includes(f.id)
              ? { ...f, x: clamp(f.x + dx, 0, page.w - f.w), y: clamp(f.y + dy, 0, page.h - f.h) }
              : f
          ),
          `nudge:${selected.join(",")}`
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, duplicate, remove, selected, mode, commit, page]);

  // close mobile sheet when nothing to show
  useEffect(() => {
    if (selected.length === 0 && tab === "props") setSheet(false);
  }, [selected, tab]);

  // ---- values (fill mode) -----------------------------------------------------------
  const setValue = useCallback((f: Field, v: FieldValue) => {
    setValues((o) => ({ ...o, [f.id]: v }));
  }, []);
  const toggleRadio = useCallback((f: Field) => {
    setValues((o) => {
      const n = { ...o };
      fieldsRef.current
        .filter((x) => x.type === "radio" && x.name === f.name)
        .forEach((x) => (n[x.id] = x.id === f.id));
      return n;
    });
  }, []);

  const missingRequired = () => {
    let n = 0;
    const groups = new Map<string, boolean>();
    fieldsRef.current.forEach((f) => {
      if (!f.required) return;
      const v = values[f.id];
      if (f.type === "checkbox") {
        if (!(typeof v === "boolean" ? v : f.checked)) n++;
      } else if (f.type === "radio") {
        const on = typeof v === "boolean" ? v : f.checked;
        groups.set(f.name, (groups.get(f.name) ?? false) || on);
      } else {
        const t = typeof v === "string" ? v : f.defaultValue;
        if (!t) n++;
      }
    });
    groups.forEach((ok) => {
      if (!ok) n++;
    });
    return n;
  };

  // ---- export actions -----------------------------------------------------------------
  const run = async (label: string, fn: () => Promise<void>) => {
    setMenu(false);
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      console.error(e);
      toast(`Failed: ${(e as Error)?.message || e}`, "err");
    } finally {
      setBusy(null);
    }
  };

  const src = () => ({ pdf: project.pdf, pages: project.pages, fields: fieldsRef.current });
  const fname = safeFileName(name);

  const exportBlank = () =>
    run("Building fillable PDF…", async () => {
      if (!fieldsRef.current.length) {
        toast("Add at least one field first", "err");
        return;
      }
      const bytes = await buildPdf(src());
      downloadBlob(new Blob([bytes as BlobPart], { type: "application/pdf" }), `${fname}-fillable.pdf`);
      toast("Fillable PDF exported");
    });

  const confirmMissing = () => {
    const m = missingRequired();
    return m === 0 || window.confirm(`${m} required field(s) are still empty. Continue anyway?`);
  };

  const exportFilled = (flatten: boolean) => {
    if (!confirmMissing()) return;
    return run(flatten ? "Building flattened PDF…" : "Building filled PDF…", async () => {
      const bytes = await buildPdf(src(), { values, flatten });
      downloadBlob(
        new Blob([bytes as BlobPart], { type: "application/pdf" }),
        `${fname}-${flatten ? "flattened" : "filled"}.pdf`
      );
      toast(flatten ? "Flattened PDF saved" : "Filled PDF saved");
    });
  };

  const print = () =>
    run("Preparing print…", async () => {
      const bytes = await buildPdf(src(), { values, flatten: true });
      await printPdfBytes(bytes);
    });

  const share = () => {
    if (!confirmMissing()) return;
    return run("Preparing…", async () => {
      const bytes = await buildPdf(src(), { values });
      const file = new File([bytes as BlobPart], `${fname}.pdf`, { type: "application/pdf" });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (isNative()) {
        await saveAndShareNative(file, `${fname}.pdf`, name);
      } else if (nav.canShare?.({ files: [file] })) {
        try {
          await nav.share({ files: [file], title: name });
        } catch (e) {
          if ((e as Error).name !== "AbortError") throw e;
        }
      } else {
        downloadBlob(file, `${fname}.pdf`);
        toast("Sharing isn't supported here – the PDF was downloaded instead");
      }
    });
  };

  const exportProject = () =>
    run("Exporting project…", async () => {
      downloadBlob(
        projectToBlob({ ...project, name, fields: fieldsRef.current }),
        `${fname}.pfstudio`
      );
      toast("Project file exported");
    });

  const resetForm = () => {
    if (window.confirm("Clear everything you've entered?")) setValues({});
  };

  // ---- ui helpers ----------------------------------------------------------------------
  const canUndo = hist.current.past.length > 0;
  const canRedo = hist.current.future.length > 0;
  const designing = mode === "design";

  const pickFromList = (f: Field) => {
    setPageIdx(f.page);
    // selection is cleared on page change; set after
    setTimeout(() => {
      setSelected([f.id]);
      setTab("props");
      setSheet(true);
    }, 0);
  };

  const iconBtn =
    "inline-flex h-10 w-10 flex-none items-center justify-center rounded-xl text-slate-200 transition hover:bg-white/10 active:bg-white/20 disabled:opacity-30 disabled:hover:bg-transparent";

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-100 text-slate-900">
      {/* ------------------------------------------------ header */}
      <header className="relative z-50 flex flex-none items-center gap-1 bg-slate-900 px-2 py-1.5 pt-[max(0.375rem,env(safe-area-inset-top))] text-white shadow-lg sm:gap-2 sm:px-3">
        <button onClick={exit} className={iconBtn} aria-label="Back to projects" title="Projects">
          <ArrowLeft size={20} />
        </button>
        <div className="min-w-0 flex-1">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full truncate rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-semibold text-white outline-none placeholder:text-slate-400 hover:border-white/20 focus:border-indigo-400 focus:bg-white/10"
            aria-label="Project name"
            placeholder="Untitled form"
          />
          <div className="flex items-center gap-1 px-2 text-[11px] text-slate-400">
            {saveState === "saving" ? (
              <>
                <Loader2 size={11} className="animate-spin" /> Saving…
              </>
            ) : saveState === "saved" ? (
              <>
                <Cloud size={11} className="text-emerald-400" /> Saved locally
              </>
            ) : (
              <>Unsaved changes…</>
            )}
            <span className="hidden sm:inline">· {fields.length} fields · {pageCount} page{pageCount > 1 ? "s" : ""}</span>
          </div>
        </div>

        <button onClick={undo} disabled={!canUndo} className={iconBtn} aria-label="Undo" title="Undo (Ctrl+Z)">
          <Undo2 size={19} />
        </button>
        <button onClick={redo} disabled={!canRedo} className={iconBtn} aria-label="Redo" title="Redo (Ctrl+Y)">
          <Redo2 size={19} />
        </button>

        <div className="mx-1 flex rounded-xl bg-white/10 p-0.5">
          <button
            onClick={() => {
              setMode("design");
            }}
            className={`flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition ${
              designing ? "bg-white text-slate-900 shadow" : "text-slate-300"
            }`}
            aria-pressed={designing}
          >
            <PencilRuler size={16} /> <span className="hidden sm:inline">Design</span>
          </button>
          <button
            onClick={() => {
              setMode("fill");
              setSelected([]);
              setSheet(false);
            }}
            className={`flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition ${
              !designing ? "bg-white text-slate-900 shadow" : "text-slate-300"
            }`}
            aria-pressed={!designing}
          >
            <Eye size={16} /> <span className="hidden sm:inline">Fill</span>
          </button>
        </div>

        <div className="relative">
          <button
            onClick={() => setMenu((m) => !m)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-indigo-500 px-3 text-sm font-semibold text-white shadow transition hover:bg-indigo-400 active:bg-indigo-600"
            aria-haspopup="menu"
            aria-expanded={menu}
          >
            <Download size={17} /> <span className="hidden sm:inline">Export</span>
            <ChevronDown size={14} className="opacity-70" />
          </button>
          {menu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenu(false)} />
              <div
                role="menu"
                className="absolute right-0 top-12 z-50 w-72 overflow-hidden rounded-2xl bg-white py-1.5 text-slate-800 shadow-2xl ring-1 ring-slate-200"
              >
                <MenuItem icon={FileDown} title="Fillable PDF" desc="Real AcroForm – works in any PDF reader" onClick={exportBlank} />
                <MenuHeading>Your entries (Fill mode)</MenuHeading>
                <MenuItem icon={Check} title="Save filled PDF" desc="Values entered, fields stay editable" onClick={() => exportFilled(false)} />
                <MenuItem icon={FileDown} title="Save flattened PDF" desc="Values baked into the pages" onClick={() => exportFilled(true)} />
                <MenuItem icon={Printer} title="Print" desc="Print or save as PDF via system dialog" onClick={print} />
                <MenuItem icon={Share2} title="Share" desc="Send the filled PDF to another app" onClick={share} />
                <MenuHeading>Project</MenuHeading>
                <MenuItem icon={FileJson} title="Export project file" desc="Backup (.pfstudio) to reopen later" onClick={exportProject} />
              </div>
            </>
          )}
        </div>
      </header>

      {/* ------------------------------------------------ main */}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* canvas */}
        <div className="relative order-1 min-h-0 min-w-0 flex-1 md:order-2">
          <div
            ref={scrollerRef}
            className="absolute inset-0 overflow-auto overscroll-contain bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:18px_18px]"
            style={{ touchAction: "pan-x pan-y" }}
          >
            <div className="flex min-h-full w-max min-w-full items-start justify-center p-4 pb-32 pt-16 md:p-8 md:pb-32 md:pt-16">
              {doc && page ? (
                <PageView
                  doc={doc}
                  pageIndex={pageIdx}
                  page={page}
                  zoom={zoom}
                  fields={fields}
                  selected={selected}
                  mode={mode}
                  values={values}
                  snap={snap}
                  multi={multi}
                  pageRef={pageElRef}
                  onSelect={setSelected}
                  onBeginGesture={beginGesture}
                  onFieldsChange={live}
                  onDropNew={(t, x, y) => addField(t, { x, y })}
                  onSetValue={setValue}
                  onToggleRadio={toggleRadio}
                  onSign={setSignFor}
                />
              ) : loadErr ? (
                <div className="mt-24 max-w-sm rounded-2xl bg-white p-6 text-center shadow">
                  <p className="font-semibold text-red-600">Could not open this PDF</p>
                  <p className="mt-1 text-sm text-slate-500">{loadErr}</p>
                </div>
              ) : (
                <div className="mt-32 flex flex-col items-center gap-3 text-slate-500">
                  <Loader2 className="animate-spin" />
                  <span className="text-sm">Rendering PDF…</span>
                </div>
              )}
            </div>
          </div>

          {/* selection bar */}
          {designing && selected.length > 0 && (
            <div className="absolute inset-x-0 top-2 z-30 flex justify-center px-2">
              <div className="flex max-w-full items-center gap-0.5 overflow-x-auto rounded-2xl bg-slate-900/95 p-1 text-white shadow-xl backdrop-blur [scrollbar-width:none]">
                <span className="flex-none px-2 text-xs font-semibold text-indigo-200">
                  {selected.length > 1 ? `${selected.length} selected` : "1 selected"}
                </span>
                <BarBtn label="Duplicate" onClick={duplicate}><Copy size={17} /></BarBtn>
                <BarBtn label="Delete" onClick={remove} danger><Trash2 size={17} /></BarBtn>
                <Sep />
                <BarBtn label="Align left" onClick={() => applyAlign("left")}><AlignStartVertical size={17} /></BarBtn>
                <BarBtn label="Align center" onClick={() => applyAlign("center")}><AlignCenterVertical size={17} /></BarBtn>
                <BarBtn label="Align right" onClick={() => applyAlign("right")}><AlignEndVertical size={17} /></BarBtn>
                <BarBtn label="Align top" onClick={() => applyAlign("top")}><AlignStartHorizontal size={17} /></BarBtn>
                <BarBtn label="Align middle" onClick={() => applyAlign("middle")}><AlignCenterHorizontal size={17} /></BarBtn>
                <BarBtn label="Align bottom" onClick={() => applyAlign("bottom")}><AlignEndHorizontal size={17} /></BarBtn>
                <Sep />
                <BarBtn label="Distribute horizontally" disabled={selected.length < 3} onClick={() => commit(distributeFields(fieldsRef.current, selected, "h"))}><AlignHorizontalSpaceBetween size={17} /></BarBtn>
                <BarBtn label="Distribute vertically" disabled={selected.length < 3} onClick={() => commit(distributeFields(fieldsRef.current, selected, "v"))}><AlignVerticalSpaceBetween size={17} /></BarBtn>
                <BarBtn label="Match width" disabled={selected.length < 2} onClick={() => commit(matchSize(fieldsRef.current, selected, "w"))}><MoveHorizontal size={17} /></BarBtn>
                <BarBtn label="Match height" disabled={selected.length < 2} onClick={() => commit(matchSize(fieldsRef.current, selected, "h"))}><MoveVertical size={17} /></BarBtn>
                <Sep />
                <BarBtn label="Properties" className="lg:hidden" onClick={() => { setTab("props"); setSheet(true); }}><SlidersHorizontal size={17} /></BarBtn>
                <BarBtn label="Deselect" onClick={() => setSelected([])}><X size={17} /></BarBtn>
              </div>
            </div>
          )}

          {/* page + zoom */}
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-30 flex justify-center px-2">
            <div className="pointer-events-auto flex items-center gap-0.5 rounded-2xl bg-white/95 p-1 text-slate-700 shadow-xl ring-1 ring-slate-200 backdrop-blur">
              <PillBtn label="Previous page" disabled={pageIdx === 0} onClick={() => setPageIdx((i) => Math.max(0, i - 1))}>
                <ChevronLeft size={18} />
              </PillBtn>
              <div className="relative">
                <select
                  value={pageIdx}
                  onChange={(e) => setPageIdx(parseInt(e.target.value))}
                  className="h-9 appearance-none rounded-lg bg-transparent pl-2 pr-2 text-center text-sm font-semibold outline-none hover:bg-slate-100"
                  aria-label="Go to page"
                >
                  {project.pages.map((_, i) => (
                    <option key={i} value={i}>
                      {i + 1} / {pageCount}
                    </option>
                  ))}
                </select>
              </div>
              <PillBtn label="Next page" disabled={pageIdx >= pageCount - 1} onClick={() => setPageIdx((i) => Math.min(pageCount - 1, i + 1))}>
                <ChevronRight size={18} />
              </PillBtn>
              <span className="mx-1 h-5 w-px bg-slate-200" />
              <PillBtn label="Zoom out" onClick={() => zoomBy(1 / 1.25)}><ZoomOut size={18} /></PillBtn>
              <button
                onClick={() => zoomBy(1 / zoomRef.current)}
                className="h-9 min-w-[3.2rem] rounded-lg px-1 text-xs font-semibold tabular-nums hover:bg-slate-100"
                title="Reset to 100%"
              >
                {Math.round(zoom * 100)}%
              </button>
              <PillBtn label="Zoom in" onClick={() => zoomBy(1.25)}><ZoomIn size={18} /></PillBtn>
              <PillBtn label="Fit to width" onClick={fit}><Maximize size={17} /></PillBtn>
            </div>
          </div>
        </div>

        {/* palette / fill actions */}
        <nav
          className="order-2 flex flex-none gap-1 overflow-x-auto border-t border-slate-200 bg-white p-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] md:order-1 md:w-[88px] md:flex-col md:overflow-y-auto md:overflow-x-hidden md:border-r md:border-t-0 md:pb-1.5"
          aria-label={designing ? "Field tools" : "Form actions"}
        >
          {designing ? (
            <>
              {FIELD_ORDER.map((t) => {
                const I = FIELD_ICONS[t];
                return (
                  <button
                    key={t}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("application/x-pfs-field", t);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    onClick={() => addField(t)}
                    className="group flex min-w-[64px] flex-none flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-semibold text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-700 active:bg-indigo-100 md:min-w-0"
                    title={`Add ${FIELD_META[t].label} field (tap, or drag onto the page)`}
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700 transition group-hover:bg-indigo-600 group-hover:text-white">
                      <I size={18} />
                    </span>
                    {FIELD_META[t].label}
                  </button>
                );
              })}
              <div className="mx-1 w-px flex-none self-stretch bg-slate-200 md:mx-0 md:my-1 md:h-px md:w-auto md:self-auto" />
              <ToolToggle active={multi} onClick={() => setMulti((m) => !m)} label="Multi" title="Multi-select: tap several fields">
                <SquareMousePointer size={18} />
              </ToolToggle>
              <ToolToggle active={snap} onClick={() => setSnap((m) => !m)} label="Snap" title="Snap to 5pt grid">
                <Grid3x3 size={18} />
              </ToolToggle>
              <ToolToggle
                active={false}
                className="lg:hidden"
                onClick={() => {
                  setTab("fields");
                  setSheet(true);
                }}
                label="Fields"
                title="List all fields"
              >
                <List size={18} />
              </ToolToggle>
            </>
          ) : (
            <div className="flex w-full justify-around gap-1 md:flex-col md:justify-start">
              <ToolToggle active={false} onClick={() => exportFilled(false)} label="Save" title="Save filled PDF">
                <FileDown size={18} />
              </ToolToggle>
              <ToolToggle active={false} onClick={() => exportFilled(true)} label="Flatten" title="Save flattened PDF">
                <Check size={18} />
              </ToolToggle>
              <ToolToggle active={false} onClick={print} label="Print" title="Print">
                <Printer size={18} />
              </ToolToggle>
              <ToolToggle active={false} onClick={share} label="Share" title="Share">
                <Share2 size={18} />
              </ToolToggle>
              <ToolToggle active={false} onClick={resetForm} label="Reset" title="Clear entries">
                <RotateCcw size={18} />
              </ToolToggle>
            </div>
          )}
        </nav>

        {/* properties */}
        {designing && (
          <>
            {sheet && (
              <div
                className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden"
                onClick={() => setSheet(false)}
              />
            )}
            <aside
              className={`fixed inset-x-0 bottom-0 z-40 flex h-[62dvh] flex-col rounded-t-2xl bg-white shadow-[0_-8px_30px_rgba(15,23,42,0.25)] transition-transform duration-200 lg:static lg:order-3 lg:h-auto lg:w-80 lg:flex-none lg:translate-y-0 lg:rounded-none lg:border-l lg:border-slate-200 lg:shadow-none ${
                sheet ? "translate-y-0" : "translate-y-full"
              }`}
              aria-label="Field properties"
            >
              <div className="flex flex-none items-center justify-between px-4 pb-1 pt-2 lg:hidden">
                <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-300" />
                <button
                  onClick={() => setSheet(false)}
                  className="absolute right-2 top-1.5 rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                  aria-label="Close panel"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="min-h-0 flex-1">
                <Properties
                  tab={tab}
                  setTab={setTab}
                  fields={fields}
                  selected={selFields}
                  pageInfos={project.pages}
                  currentPage={pageIdx}
                  onChange={updateSelected}
                  onDuplicate={duplicate}
                  onDelete={remove}
                  onPick={pickFromList}
                />
              </div>
            </aside>
          </>
        )}
      </div>

      {signFor && (
        <SignaturePad
          onCancel={() => setSignFor(null)}
          onApply={(url) => {
            setValue(signFor, url);
            setSignFor(null);
          }}
        />
      )}

      {busy && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px]">
          <div className="flex items-center gap-3 rounded-2xl bg-white px-6 py-4 text-sm font-semibold text-slate-800 shadow-2xl">
            <Loader2 className="animate-spin text-indigo-600" /> {busy}
          </div>
        </div>
      )}
      {toastNode}
    </div>
  );
}

// ---- small presentational helpers --------------------------------------------------------

function MenuHeading({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-1 border-t border-slate-100 px-4 pb-1 pt-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
      {children}
    </div>
  );
}

function MenuItem({
  icon: I,
  title,
  desc,
  onClick,
}: {
  icon: typeof Download;
  title: string;
  desc: string;
  onClick: () => void;
}) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-start gap-3 px-4 py-2 text-left hover:bg-indigo-50"
    >
      <span className="mt-0.5 flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
        <I size={16} />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-slate-500">{desc}</span>
      </span>
    </button>
  );
}

function BarBtn({
  children,
  label,
  onClick,
  disabled,
  danger,
  className = "",
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  className?: string;
}) {
  return (
    <button
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-10 w-10 flex-none items-center justify-center rounded-xl transition hover:bg-white/15 active:bg-white/25 disabled:opacity-30 ${
        danger ? "text-red-300 hover:text-red-200" : ""
      } ${className}`}
    >
      {children}
    </button>
  );
}

function Sep() {
  return <span className="mx-0.5 h-6 w-px flex-none bg-white/15" />;
}

function PillBtn({
  children,
  label,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-9 w-9 flex-none items-center justify-center rounded-lg transition hover:bg-slate-100 active:bg-slate-200 disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function ToolToggle({
  children,
  label,
  title,
  active,
  onClick,
  className = "",
}: {
  children: React.ReactNode;
  label: string;
  title: string;
  active: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={`flex min-w-[64px] flex-none flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-semibold transition md:min-w-0 ${
        active
          ? "bg-indigo-600 text-white"
          : "text-slate-600 hover:bg-slate-100 active:bg-slate-200"
      } ${className}`}
    >
      <span className="flex h-9 w-9 items-center justify-center">{children}</span>
      {label}
    </button>
  );
}
