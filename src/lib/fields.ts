import type { Field, FieldType, PageInfo } from "../types";

export const FIELD_META: Record<
  FieldType,
  { label: string; w: number; h: number; base: string }
> = {
  text: { label: "Text", w: 160, h: 22, base: "Text" },
  multiline: { label: "Multiline", w: 220, h: 70, base: "Multiline" },
  checkbox: { label: "Checkbox", w: 16, h: 16, base: "Checkbox" },
  radio: { label: "Radio", w: 16, h: 16, base: "RadioGroup" },
  dropdown: { label: "Dropdown", w: 150, h: 22, base: "Dropdown" },
  date: { label: "Date", w: 110, h: 22, base: "Date" },
  number: { label: "Number", w: 90, h: 22, base: "Number" },
  signature: { label: "Signature", w: 170, h: 54, base: "Signature" },
};

export const FIELD_ORDER: FieldType[] = [
  "text",
  "multiline",
  "checkbox",
  "radio",
  "dropdown",
  "date",
  "number",
  "signature",
];

export const DATE_FORMATS = ["yyyy-mm-dd", "dd/mm/yyyy", "mm/dd/yyyy", "dd.mm.yyyy"];

export const uid = () =>
  Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

export const clamp = (v: number, a: number, b: number) =>
  Math.min(Math.max(v, a), Math.max(a, b));

export function nextName(base: string, fields: Field[]) {
  const used = new Set(fields.map((f) => f.name));
  let i = 1;
  while (used.has(`${base}${i}`)) i++;
  return `${base}${i}`;
}

export function createField(
  type: FieldType,
  page: number,
  pageInfo: PageInfo,
  cx: number,
  cy: number,
  fields: Field[],
  like?: Field
): Field {
  const m = FIELD_META[type];
  const w = m.w;
  const h = m.h;
  const x = clamp(cx - w / 2, 0, pageInfo.w - w);
  const y = clamp(cy - h / 2, 0, pageInfo.h - h);
  const boxed = type === "checkbox" || type === "radio" || type === "signature";
  let name = nextName(m.base, fields);
  let exportValue = "Choice1";
  if (type === "radio") {
    if (like && like.type === "radio") {
      name = like.name;
      const group = fields.filter((f) => f.type === "radio" && f.name === name);
      let i = group.length + 1;
      const used = new Set(group.map((g) => g.exportValue));
      while (used.has(`Choice${i}`)) i++;
      exportValue = `Choice${i}`;
    }
  }
  return {
    id: uid(),
    type,
    page,
    x,
    y,
    w,
    h,
    name,
    tooltip: "",
    required: false,
    readOnly: false,
    defaultValue: "",
    checked: false,
    exportValue,
    options: type === "dropdown" ? ["Option 1", "Option 2", "Option 3"] : [],
    fontSize: type === "multiline" ? 11 : 12,
    font: "Helvetica",
    color: "#000000",
    bg: "",
    borderColor: boxed ? "#000000" : "",
    borderWidth: boxed ? 1 : 0,
    align: 0,
    maxLength: 0,
    dateFormat: "dd/mm/yyyy",
  };
}

/** Convert a rect in displayed (top-left) coordinates to PDF user space. */
export function fieldToPdfRect(f: Field, p: PageInfo) {
  const rot = ((p.rotation % 360) + 360) % 360;
  const swap = rot === 90 || rot === 270;
  const uw = swap ? p.h : p.w;
  const uh = swap ? p.w : p.h;
  let x: number, y: number, w: number, h: number;
  switch (rot) {
    case 90:
      x = f.y;
      y = uh - f.x - f.w;
      w = f.h;
      h = f.w;
      break;
    case 180:
      x = uw - f.x - f.w;
      y = uh - f.y - f.h;
      w = f.w;
      h = f.h;
      break;
    case 270:
      x = uw - f.y - f.h;
      y = f.x;
      w = f.h;
      h = f.w;
      break;
    default:
      x = f.x;
      y = f.y;
      w = f.w;
      h = f.h;
  }
  return { x: p.view[0] + x, y: p.view[1] + (uh - y - h), width: w, height: h };
}

export type AlignMode = "left" | "center" | "right" | "top" | "middle" | "bottom";

export function alignFields(
  all: Field[],
  ids: string[],
  mode: AlignMode,
  page: PageInfo
): Field[] {
  const sel = all.filter((f) => ids.includes(f.id));
  if (!sel.length) return all;
  let minX = 0,
    maxX = page.w,
    minY = 0,
    maxY = page.h;
  if (sel.length > 1) {
    minX = Math.min(...sel.map((f) => f.x));
    maxX = Math.max(...sel.map((f) => f.x + f.w));
    minY = Math.min(...sel.map((f) => f.y));
    maxY = Math.max(...sel.map((f) => f.y + f.h));
  }
  return all.map((f) => {
    if (!ids.includes(f.id)) return f;
    switch (mode) {
      case "left":
        return { ...f, x: minX };
      case "center":
        return { ...f, x: (minX + maxX) / 2 - f.w / 2 };
      case "right":
        return { ...f, x: maxX - f.w };
      case "top":
        return { ...f, y: minY };
      case "middle":
        return { ...f, y: (minY + maxY) / 2 - f.h / 2 };
      case "bottom":
        return { ...f, y: maxY - f.h };
    }
  });
}

export function distributeFields(
  all: Field[],
  ids: string[],
  axis: "h" | "v"
): Field[] {
  const sel = all.filter((f) => ids.includes(f.id));
  if (sel.length < 3) return all;
  const sorted = [...sel].sort((a, b) => (axis === "h" ? a.x - b.x : a.y - b.y));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const total =
    axis === "h"
      ? last.x + last.w - first.x - sorted.reduce((s, f) => s + f.w, 0)
      : last.y + last.h - first.y - sorted.reduce((s, f) => s + f.h, 0);
  const gap = total / (sorted.length - 1);
  const pos = new Map<string, number>();
  let cur = axis === "h" ? first.x : first.y;
  sorted.forEach((f) => {
    pos.set(f.id, cur);
    cur += (axis === "h" ? f.w : f.h) + gap;
  });
  return all.map((f) =>
    pos.has(f.id)
      ? axis === "h"
        ? { ...f, x: pos.get(f.id)! }
        : { ...f, y: pos.get(f.id)! }
      : f
  );
}

export function matchSize(all: Field[], ids: string[], dim: "w" | "h"): Field[] {
  const sel = all.filter((f) => ids.includes(f.id));
  if (sel.length < 2) return all;
  const v = sel[0][dim];
  return all.map((f) => (ids.includes(f.id) ? { ...f, [dim]: v } : f));
}

export function formatDate(iso: string, fmt: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return fmt.replace("yyyy", m[1]).replace("mm", m[2]).replace("dd", m[3]);
}

export function hexToRgb01(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
