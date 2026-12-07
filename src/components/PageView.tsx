import { useEffect, useRef, useState } from "react";
import { Check, PenLine } from "lucide-react";
import type { Field, FieldType, FieldValue, PageInfo, Values } from "../types";
import type { PDFDoc } from "../lib/pdfjs";
import { isCancel } from "../lib/pdfjs";
import { clamp, formatDate } from "../lib/fields";
import { FIELD_ICONS } from "./icons";

export const gesture = { pinching: false };

const GRID = 5;
const MIN = 8;

const FONT_FAMILY: Record<string, string> = {
  Helvetica: "Helvetica, Arial, sans-serif",
  TimesRoman: '"Times New Roman", Times, serif',
  Courier: '"Courier New", Courier, monospace',
};

interface Props {
  doc: PDFDoc;
  pageIndex: number;
  page: PageInfo;
  zoom: number;
  fields: Field[];
  selected: string[];
  mode: "design" | "fill";
  values: Values;
  snap: boolean;
  multi: boolean;
  pageRef: React.RefObject<HTMLDivElement | null>;
  onSelect: (ids: string[]) => void;
  onBeginGesture: () => void;
  onFieldsChange: (next: Field[]) => void;
  onDropNew: (type: FieldType, x: number, y: number) => void;
  onSetValue: (f: Field, v: FieldValue) => void;
  onToggleRadio: (f: Field) => void;
  onSign: (f: Field) => void;
}

interface Drag {
  kind: "move" | "resize";
  dir: string;
  pid: number;
  sx: number;
  sy: number;
  started: boolean;
  orig: Field[];
}

const HANDLES: [string, number, number, string][] = [
  ["nw", 0, 0, "nwse-resize"],
  ["n", 0.5, 0, "ns-resize"],
  ["ne", 1, 0, "nesw-resize"],
  ["e", 1, 0.5, "ew-resize"],
  ["se", 1, 1, "nwse-resize"],
  ["s", 0.5, 1, "ns-resize"],
  ["sw", 0, 1, "nesw-resize"],
  ["w", 0, 0.5, "ew-resize"],
];

export default function PageView(p: Props) {
  const { doc, pageIndex, page, zoom, mode } = p;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rendered, setRendered] = useState(false);
  const drag = useRef<Drag | null>(null);

  // ---- PDF rendering (debounced, double-buffered) ----------------------------
  useEffect(() => {
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<unknown> } | null = null;
    const timer = window.setTimeout(async () => {
      try {
        const pg = await doc.getPage(pageIndex + 1);
        if (cancelled) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        let scale = Math.max(zoom * dpr, 1);
        const area = page.w * page.h * scale * scale;
        const maxPx = 16_000_000;
        if (area > maxPx) scale *= Math.sqrt(maxPx / area);
        const vp = pg.getViewport({ scale });
        const off = document.createElement("canvas");
        off.width = Math.max(1, Math.floor(vp.width));
        off.height = Math.max(1, Math.floor(vp.height));
        task = pg.render({ canvas: off, viewport: vp });
        await task.promise;
        if (cancelled) return;
        const c = canvasRef.current;
        if (!c) return;
        c.width = off.width;
        c.height = off.height;
        c.getContext("2d")!.drawImage(off, 0, 0);
        setRendered(true);
      } catch (e) {
        if (!isCancel(e)) console.error(e);
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      try {
        task?.cancel();
      } catch {
        /* ignore */
      }
    };
  }, [doc, pageIndex, zoom, page.w, page.h]);

  useEffect(() => setRendered(false), [pageIndex, doc]);

  const pageFields = p.fields.filter((f) => f.page === pageIndex);

  // ---- interaction ---------------------------------------------------------------
  const onFieldDown = (e: React.PointerEvent, f: Field) => {
    if (mode !== "design") return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.stopPropagation();
    if (gesture.pinching) return;
    const additive = e.shiftKey || e.ctrlKey || e.metaKey || p.multi;
    let sel = p.selected;
    const wasSelected = sel.includes(f.id);
    if (additive) {
      sel = wasSelected ? sel.filter((i) => i !== f.id) : [...sel, f.id];
      p.onSelect(sel);
      if (!sel.includes(f.id)) return;
    } else if (!wasSelected) {
      sel = [f.id];
      p.onSelect(sel);
    }
    // on touch, the first tap only selects; drag requires an already-selected field
    if (e.pointerType === "touch" && !wasSelected && !additive) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = {
      kind: "move",
      dir: "",
      pid: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      started: false,
      orig: p.fields.filter((x) => sel.includes(x.id)),
    };
  };

  const onHandleDown = (e: React.PointerEvent, f: Field, dir: string) => {
    e.stopPropagation();
    if (e.pointerType === "mouse" && e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = {
      kind: "resize",
      dir,
      pid: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      started: false,
      orig: [f],
    };
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pid) return;
    if (gesture.pinching) {
      drag.current = null;
      return;
    }
    if (!d.started) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
      d.started = true;
      p.onBeginGesture();
    }
    let dx = (e.clientX - d.sx) / zoom;
    let dy = (e.clientY - d.sy) / zoom;
    const sn = (v: number) => (p.snap ? Math.round(v / GRID) * GRID : v);

    if (d.kind === "move") {
      const minX = Math.min(...d.orig.map((o) => o.x));
      const minY = Math.min(...d.orig.map((o) => o.y));
      const maxX = Math.max(...d.orig.map((o) => o.x + o.w));
      const maxY = Math.max(...d.orig.map((o) => o.y + o.h));
      const nx = clamp(sn(minX + dx), 0, page.w - (maxX - minX));
      const ny = clamp(sn(minY + dy), 0, page.h - (maxY - minY));
      dx = nx - minX;
      dy = ny - minY;
      const map = new Map(d.orig.map((o) => [o.id, o]));
      p.onFieldsChange(
        p.fields.map((f) => {
          const o = map.get(f.id);
          return o ? { ...f, x: o.x + dx, y: o.y + dy } : f;
        })
      );
    } else {
      const o = d.orig[0];
      let x1 = o.x,
        y1 = o.y,
        x2 = o.x + o.w,
        y2 = o.y + o.h;
      if (d.dir.includes("e")) x2 = clamp(sn(o.x + o.w + dx), x1 + MIN, page.w);
      if (d.dir.includes("w")) x1 = clamp(sn(o.x + dx), 0, x2 - MIN);
      if (d.dir.includes("s")) y2 = clamp(sn(o.y + o.h + dy), y1 + MIN, page.h);
      if (d.dir.includes("n")) y1 = clamp(sn(o.y + dy), 0, y2 - MIN);
      p.onFieldsChange(
        p.fields.map((f) =>
          f.id === o.id ? { ...f, x: x1, y: y1, w: x2 - x1, h: y2 - y1 } : f
        )
      );
    }
  };

  const onUp = (e: React.PointerEvent) => {
    if (drag.current && drag.current.pid === e.pointerId) drag.current = null;
  };

  const toPage = (clientX: number, clientY: number) => {
    const r = p.pageRef.current!.getBoundingClientRect();
    return { x: (clientX - r.left) / zoom, y: (clientY - r.top) / zoom };
  };

  // ---- render --------------------------------------------------------------------
  const single = p.selected.length === 1 ? p.selected[0] : null;

  return (
    <div
      ref={p.pageRef}
      className="relative flex-none select-none bg-white shadow-[0_4px_24px_rgba(15,23,42,0.25)] ring-1 ring-slate-300"
      style={{ width: page.w * zoom, height: page.h * zoom }}
      onClick={(e) => {
        if (mode !== "design") return;
        if ((e.target as HTMLElement).closest("[data-field]")) return;
        if (!p.multi) p.onSelect([]);
      }}
      onDragOver={(e) => {
        if (mode === "design") e.preventDefault();
      }}
      onDrop={(e) => {
        const t = e.dataTransfer.getData("application/x-pfs-field") as FieldType;
        if (!t) return;
        e.preventDefault();
        const pt = toPage(e.clientX, e.clientY);
        p.onDropNew(t, pt.x, pt.y);
      }}
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
      {!rendered && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-indigo-500" />
        </div>
      )}

      {pageFields.map((f) =>
        mode === "design" ? (
          <DesignField
            key={f.id}
            f={f}
            zoom={zoom}
            selected={p.selected.includes(f.id)}
            showHandles={single === f.id}
            onDown={onFieldDown}
            onHandleDown={onHandleDown}
            onMove={onMove}
            onUp={onUp}
          />
        ) : (
          <FillField
            key={f.id}
            f={f}
            zoom={zoom}
            values={p.values}
            onSetValue={p.onSetValue}
            onToggleRadio={p.onToggleRadio}
            onSign={p.onSign}
          />
        )
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------

function DesignField({
  f,
  zoom,
  selected,
  showHandles,
  onDown,
  onHandleDown,
  onMove,
  onUp,
}: {
  f: Field;
  zoom: number;
  selected: boolean;
  showHandles: boolean;
  onDown: (e: React.PointerEvent, f: Field) => void;
  onHandleDown: (e: React.PointerEvent, f: Field, dir: string) => void;
  onMove: (e: React.PointerEvent) => void;
  onUp: (e: React.PointerEvent) => void;
}) {
  const hasBorder = f.borderWidth > 0 && !!f.borderColor;
  const wpx = f.w * zoom;
  const hpx = f.h * zoom;
  const Icon = FIELD_ICONS[f.type];
  const fs = Math.max(6, Math.min((f.fontSize || 12) * zoom, hpx * 0.8));
  const roomy = Math.min(wpx, hpx) > 52;
  const hs = clamp(Math.min(wpx, hpx) / 2.5, 12, 26);
  const label =
    f.type === "radio" ? `${f.name} · ${f.exportValue}` : f.name;

  return (
    <div
      data-field
      onPointerDown={(e) => onDown(e, f)}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      className="absolute"
      style={{
        left: f.x * zoom,
        top: f.y * zoom,
        width: wpx,
        height: hpx,
        touchAction: selected ? "none" : "pan-x pan-y",
        cursor: "move",
        zIndex: selected ? 20 : 10,
      }}
    >
      <div
        className="absolute inset-0 overflow-hidden"
        style={{
          background: f.bg || "rgba(79,70,229,0.12)",
          border: hasBorder
            ? `${Math.max(1, f.borderWidth * zoom)}px solid ${f.borderColor}`
            : "1px dashed rgba(67,56,202,0.75)",
          borderRadius: f.type === "radio" ? "50%" : 2,
          boxShadow: selected
            ? "0 0 0 2px #4f46e5, 0 0 0 5px rgba(79,70,229,0.25)"
            : undefined,
        }}
      >
        {f.type === "checkbox" || f.type === "radio" ? (
          f.checked ? (
            <div className="flex h-full w-full items-center justify-center" style={{ color: f.color }}>
              {f.type === "radio" ? (
                <div className="rounded-full" style={{ width: "50%", height: "50%", background: f.color }} />
              ) : (
                <Check style={{ width: "80%", height: "80%" }} strokeWidth={3} />
              )}
            </div>
          ) : null
        ) : f.type === "signature" ? (
          <div className="flex h-full w-full items-center justify-center gap-1 text-indigo-700/70">
            <PenLine size={Math.min(18, Math.max(10, hpx * 0.35))} />
            {wpx > 90 && <span style={{ fontSize: Math.max(9, Math.min(12, hpx * 0.25)) }}>Signature</span>}
          </div>
        ) : (
          <div
            className="flex h-full w-full items-center overflow-hidden whitespace-nowrap px-1"
            style={{
              fontSize: fs,
              fontFamily: FONT_FAMILY[f.font],
              color: f.defaultValue || (f.type === "dropdown" && f.options.length) ? f.color : "rgba(55,48,163,0.55)",
              justifyContent: f.align === 1 ? "center" : f.align === 2 ? "flex-end" : "flex-start",
              alignItems: f.type === "multiline" ? "flex-start" : "center",
              whiteSpace: f.type === "multiline" ? "pre-wrap" : "nowrap",
            }}
          >
            {f.type === "dropdown"
              ? f.defaultValue || f.options[0] || ""
              : f.type === "date"
                ? f.defaultValue
                  ? formatDate(f.defaultValue, f.dateFormat)
                  : f.dateFormat
                : f.defaultValue || (roomy || wpx > 70 ? f.name : "")}
            {f.type === "dropdown" && (
              <span className="ml-auto pl-1 opacity-60">▾</span>
            )}
          </div>
        )}
      </div>

      {selected && (
        <div
          className="pointer-events-none absolute left-0 flex items-center gap-1 whitespace-nowrap rounded-md bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white shadow"
          style={f.y * zoom < 24 ? { top: "100%", marginTop: 6 } : { bottom: "100%", marginBottom: 6 }}
        >
          <Icon size={11} />
          {label}
        </div>
      )}

      {showHandles &&
        HANDLES.filter(([d]) => roomy || d.length === 2).map(([dir, px, py, cursor]) => (
          <div
            key={dir}
            onPointerDown={(e) => onHandleDown(e, f, dir)}
            className="absolute flex items-center justify-center"
            style={{
              left: `${px * 100}%`,
              top: `${py * 100}%`,
              width: hs,
              height: hs,
              transform: "translate(-50%,-50%)",
              touchAction: "none",
              cursor,
              zIndex: 30,
            }}
          >
            <div className="h-2.5 w-2.5 rounded-full border-2 border-indigo-600 bg-white shadow" />
          </div>
        ))}
    </div>
  );
}

// ---------------------------------------------------------------------------------

function FillField({
  f,
  zoom,
  values,
  onSetValue,
  onToggleRadio,
  onSign,
}: {
  f: Field;
  zoom: number;
  values: Values;
  onSetValue: (f: Field, v: FieldValue) => void;
  onToggleRadio: (f: Field) => void;
  onSign: (f: Field) => void;
}) {
  const hasBorder = f.borderWidth > 0 && !!f.borderColor;
  const raw = values[f.id];
  const text = typeof raw === "string" ? raw : f.defaultValue;
  const bool = typeof raw === "boolean" ? raw : f.checked;
  const missing =
    f.required &&
    (f.type === "checkbox"
      ? !bool
      : f.type === "radio"
        ? false
        : f.type === "signature"
          ? !text
          : !text);

  const wrap: React.CSSProperties = {
    position: "absolute",
    left: f.x * zoom,
    top: f.y * zoom,
    width: f.w * zoom,
    height: f.h * zoom,
    background: f.bg || "rgba(59,130,246,0.14)",
    border: hasBorder ? `${Math.max(1, f.borderWidth * zoom)}px solid ${f.borderColor}` : "none",
    boxShadow: missing ? "inset 0 0 0 2px rgba(239,68,68,0.75)" : undefined,
    zIndex: 10,
    borderRadius: f.type === "radio" ? "50%" : 0,
  };
  const textStyle: React.CSSProperties = {
    width: "100%",
    height: "100%",
    background: "transparent",
    border: "none",
    outline: "none",
    padding: `0 ${2 * zoom + 1}px`,
    fontSize: Math.max(7, (f.fontSize || Math.min(f.h * 0.6, 14)) * zoom),
    fontFamily: FONT_FAMILY[f.font],
    color: f.color,
    textAlign: f.align === 1 ? "center" : f.align === 2 ? "right" : "left",
    minWidth: 0,
  };
  const title = f.tooltip || f.name;

  switch (f.type) {
    case "text":
    case "number":
      return (
        <div style={wrap} title={title}>
          <input
            style={textStyle}
            value={text}
            type={f.type === "number" ? "number" : "text"}
            inputMode={f.type === "number" ? "decimal" : undefined}
            maxLength={f.maxLength > 0 ? f.maxLength : undefined}
            readOnly={f.readOnly}
            onChange={(e) => onSetValue(f, e.target.value)}
            aria-label={title}
          />
        </div>
      );
    case "date":
      return (
        <div style={wrap} title={title}>
          <input
            style={textStyle}
            type="date"
            value={text}
            readOnly={f.readOnly}
            disabled={f.readOnly}
            onChange={(e) => onSetValue(f, e.target.value)}
            aria-label={title}
          />
        </div>
      );
    case "multiline":
      return (
        <div style={wrap} title={title}>
          <textarea
            style={{ ...textStyle, padding: `${2 * zoom}px ${2 * zoom + 1}px`, resize: "none" }}
            value={text}
            maxLength={f.maxLength > 0 ? f.maxLength : undefined}
            readOnly={f.readOnly}
            onChange={(e) => onSetValue(f, e.target.value)}
            aria-label={title}
          />
        </div>
      );
    case "dropdown":
      return (
        <div style={wrap} title={title}>
          <select
            style={{ ...textStyle, padding: "0 2px" }}
            value={text}
            disabled={f.readOnly}
            onChange={(e) => onSetValue(f, e.target.value)}
            aria-label={title}
          >
            <option value=""></option>
            {f.options.map((o, i) => (
              <option key={i} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>
      );
    case "checkbox":
      return (
        <button
          type="button"
          role="checkbox"
          aria-checked={bool}
          aria-label={title}
          title={title}
          disabled={f.readOnly}
          style={{ ...wrap, padding: 0, color: f.color, cursor: "pointer" }}
          onClick={() => onSetValue(f, !bool)}
          className="flex items-center justify-center"
        >
          {bool && <Check style={{ width: "85%", height: "85%" }} strokeWidth={3} />}
        </button>
      );
    case "radio":
      return (
        <button
          type="button"
          role="radio"
          aria-checked={bool}
          aria-label={title}
          title={title}
          disabled={f.readOnly}
          style={{ ...wrap, padding: 0, cursor: "pointer" }}
          onClick={() => onToggleRadio(f)}
          className="flex items-center justify-center"
        >
          {bool && (
            <span
              className="rounded-full"
              style={{ width: "50%", height: "50%", background: f.color }}
            />
          )}
        </button>
      );
    case "signature":
      return (
        <button
          type="button"
          title={title}
          aria-label={title}
          disabled={f.readOnly}
          style={{ ...wrap, padding: 0, cursor: "pointer" }}
          onClick={() => onSign(f)}
          className="flex items-center justify-center overflow-hidden"
        >
          {text.startsWith("data:image") ? (
            <img src={text} alt="signature" className="max-h-full max-w-full object-contain" draggable={false} />
          ) : (
            <span className="flex items-center gap-1 text-xs font-medium text-blue-700">
              <PenLine size={Math.min(16, Math.max(10, f.h * zoom * 0.35))} />
              {f.w * zoom > 90 && "Tap to sign"}
            </span>
          )}
        </button>
      );
  }
}
