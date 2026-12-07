import {
  PDFDocument,
  PDFFont,
  PDFHexString,
  PDFName,
  PDFString,
  PDFRef,
  StandardFonts,
  TextAlignment,
  degrees,
  rgb,
} from "pdf-lib";
import type { Field, PageInfo, Values } from "../types";
import { fieldToPdfRect, formatDate, hexToRgb01 } from "./fields";

export interface BuildOptions {
  values?: Values;
  flatten?: boolean;
}

const color = (hex: string) => {
  const [r, g, b] = hexToRgb01(hex);
  return rgb(r, g, b);
};

function makeSanitizer(font: PDFFont) {
  const cache = new Map<string, string>();
  return (s: string, multiline: boolean) => {
    let out = "";
    for (const ch of s) {
      if (ch === "\n" || ch === "\r") {
        out += multiline ? ch : " ";
        continue;
      }
      let ok = cache.get(ch);
      if (ok === undefined) {
        try {
          font.encodeText(ch);
          ok = ch;
        } catch {
          ok = ch === "\t" ? " " : "?";
        }
        cache.set(ch, ok);
      }
      out += ok;
    }
    return out;
  };
}

function dataUrlToBytes(url: string) {
  const b64 = url.split(",")[1] || "";
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}

const pdfStr = (s: string) => {
  // ASCII -> literal string, anything else -> UTF-16 hex string
  // eslint-disable-next-line no-control-regex
  return /^[\x20-\x7e]*$/.test(s) ? PDFString.of(s) : PDFHexString.fromText(s);
};

function cleanName(raw: string, fallback: string) {
  const n = (raw || "").replace(/\./g, "_").trim();
  return n || fallback;
}

export async function buildPdf(
  src: { pdf: Uint8Array; pages: PageInfo[]; fields: Field[] },
  opts: BuildOptions = {}
): Promise<Uint8Array> {
  const values = opts.values ?? {};
  const doc = await PDFDocument.load(src.pdf, {
    ignoreEncryption: true,
    updateMetadata: false,
  });
  const form = doc.getForm();
  const ctx = doc.context;

  const fonts = {
    Helvetica: await doc.embedFont(StandardFonts.Helvetica),
    TimesRoman: await doc.embedFont(StandardFonts.TimesRoman),
    Courier: await doc.embedFont(StandardFonts.Courier),
  };
  const sanitizers = {
    Helvetica: makeSanitizer(fonts.Helvetica),
    TimesRoman: makeSanitizer(fonts.TimesRoman),
    Courier: makeSanitizer(fonts.Courier),
  };

  const used = new Set<string>();
  try {
    form.getFields().forEach((f) => used.add(f.getName()));
  } catch {
    /* ignore broken existing forms */
  }

  const valText = (f: Field) => {
    const v = values[f.id];
    return typeof v === "string" ? v : f.defaultValue;
  };
  const valBool = (f: Field) => {
    const v = values[f.id];
    return typeof v === "boolean" ? v : f.checked;
  };

  const sorted = [...src.fields]
    .filter((f) => f.page >= 0 && f.page < doc.getPageCount())
    .sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);

  // ---- unique names -------------------------------------------------------
  const nameOf = new Map<string, string>();
  const radioGroups = new Map<string, string>(); // user name -> final name
  sorted.forEach((f, i) => {
    if (f.type === "radio") return;
    let n = cleanName(f.name, `${f.type}_${i + 1}`);
    let base = n;
    let k = 2;
    while (used.has(n)) n = `${base}_${k++}`;
    used.add(n);
    nameOf.set(f.id, n);
  });
  sorted.forEach((f, i) => {
    if (f.type !== "radio") return;
    const key = cleanName(f.name, `radio_${i + 1}`);
    if (!radioGroups.has(key)) {
      let n = key;
      let k = 2;
      while (used.has(n)) n = `${key}_${k++}`;
      used.add(n);
      radioGroups.set(key, n);
    }
  });

  const radioObjs = new Map<string, ReturnType<typeof form.createRadioGroup>>();
  const radioOptionsUsed = new Map<string, Set<string>>();
  const radioSelected = new Map<string, string>();

  for (const f of sorted) {
    const info = src.pages[f.page];
    const page = doc.getPage(f.page);
    const r = fieldToPdfRect(f, info);
    const font = fonts[f.font] ?? fonts.Helvetica;
    const sanitize = sanitizers[f.font] ?? sanitizers.Helvetica;
    const rot = info.rotation;
    const hasBorder = f.borderWidth > 0 && !!f.borderColor;
    const common = {
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      textColor: color(f.color),
      backgroundColor: f.bg ? color(f.bg) : undefined,
      borderColor: hasBorder ? color(f.borderColor) : undefined,
      borderWidth: hasBorder ? f.borderWidth : 0,
      rotate: degrees(rot),
      font,
    };
    const tooltip = f.tooltip || f.name;

    switch (f.type) {
      case "text":
      case "multiline":
      case "date":
      case "number": {
        const tf = form.createTextField(nameOf.get(f.id)!);
        const multi = f.type === "multiline";
        if (multi) tf.enableMultiline();
        tf.setAlignment(
          f.align === 1
            ? TextAlignment.Center
            : f.align === 2
              ? TextAlignment.Right
              : TextAlignment.Left
        );
        let txt = valText(f);
        if (f.type === "date") txt = formatDate(txt, f.dateFormat);
        txt = sanitize(txt, multi);
        if (f.maxLength > 0) {
          txt = txt.slice(0, f.maxLength);
          tf.setMaxLength(f.maxLength);
        }
        tf.addToPage(page, common);
        tf.setFontSize(Math.max(0, f.fontSize));
        if (txt) tf.setText(txt);
        if (f.required) tf.enableRequired();
        if (f.readOnly) tf.enableReadOnly();
        tf.updateAppearances(font);
        tf.acroField.dict.set(PDFName.of("TU"), pdfStr(tooltip));
        if (f.type === "date") {
          const fmt = f.dateFormat;
          tf.acroField.dict.set(
            PDFName.of("AA"),
            ctx.obj({
              F: {
                S: "JavaScript",
                JS: PDFString.of(`AFDate_FormatEx("${fmt}");`),
              },
              K: {
                S: "JavaScript",
                JS: PDFString.of(`AFDate_KeystrokeEx("${fmt}");`),
              },
            })
          );
        } else if (f.type === "number") {
          tf.acroField.dict.set(
            PDFName.of("AA"),
            ctx.obj({
              K: {
                S: "JavaScript",
                JS: PDFString.of(`AFNumber_Keystroke(0, 0, 0, 0, "", true);`),
              },
            })
          );
        }
        break;
      }
      case "checkbox": {
        const cb = form.createCheckBox(nameOf.get(f.id)!);
        cb.addToPage(page, common);
        if (valBool(f)) cb.check();
        if (f.required) cb.enableRequired();
        if (f.readOnly) cb.enableReadOnly();
        cb.acroField.dict.set(PDFName.of("TU"), pdfStr(tooltip));
        break;
      }
      case "radio": {
        const key = cleanName(f.name, "radio");
        const finalName = radioGroups.get(key) ?? key;
        let group = radioObjs.get(finalName);
        if (!group) {
          group = form.createRadioGroup(finalName);
          radioObjs.set(finalName, group);
          radioOptionsUsed.set(finalName, new Set());
          group.acroField.dict.set(PDFName.of("TU"), pdfStr(tooltip));
        }
        const usedOpts = radioOptionsUsed.get(finalName)!;
        let opt = (f.exportValue || "Choice").trim() || "Choice";
        const base = opt;
        let k = 2;
        while (usedOpts.has(opt)) opt = `${base}_${k++}`;
        usedOpts.add(opt);
        group.addOptionToPage(opt, page, common);
        if (valBool(f)) radioSelected.set(finalName, opt);
        if (f.required) group.enableRequired();
        if (f.readOnly) group.enableReadOnly();
        break;
      }
      case "dropdown": {
        const dd = form.createDropdown(nameOf.get(f.id)!);
        const opts2 = (f.options.length ? f.options : ["Option 1"])
          .map((o) => sanitize(o, false))
          .filter((o, i, a) => o !== "" && a.indexOf(o) === i);
        dd.addOptions(opts2);
        const sel = sanitize(valText(f), false);
        if (sel && opts2.includes(sel)) dd.select(sel);
        dd.addToPage(page, common);
        dd.setFontSize(Math.max(0, f.fontSize));
        if (f.required) dd.enableRequired();
        if (f.readOnly) dd.enableReadOnly();
        dd.updateAppearances(font);
        dd.acroField.dict.set(PDFName.of("TU"), pdfStr(tooltip));
        break;
      }
      case "signature": {
        await addSignature(doc, form, page.ref, page, f, r, rot, {
          signature: valText(f),
          label: !opts.flatten,
          nameStr: nameOf.get(f.id)!,
          tooltip,
          fontRef: fonts.Helvetica,
        });
        break;
      }
    }
  }

  radioSelected.forEach((opt, name) => {
    try {
      radioObjs.get(name)?.select(opt);
    } catch {
      /* ignore */
    }
  });

  if (opts.flatten) form.flatten();

  doc.setProducer("PDF Form Studio");
  doc.setModificationDate(new Date());
  return doc.save();
}

async function addSignature(
  doc: PDFDocument,
  form: ReturnType<PDFDocument["getForm"]>,
  pageRef: PDFRef,
  page: ReturnType<PDFDocument["getPage"]>,
  f: Field,
  r: { x: number; y: number; width: number; height: number },
  rot: number,
  o: {
    signature: string;
    label: boolean;
    nameStr: string;
    tooltip: string;
    fontRef: PDFFont;
  }
) {
  const ctx = doc.context;
  const dw = f.w;
  const dh = f.h;
  const hasBorder = f.borderWidth > 0 && !!f.borderColor;
  const bw = hasBorder ? f.borderWidth : 0;
  const n = (v: number) => v.toFixed(3);
  let content = "q\n";
  if (f.bg) {
    const [R, G, B] = hexToRgb01(f.bg);
    content += `${n(R)} ${n(G)} ${n(B)} rg 0 0 ${n(dw)} ${n(dh)} re f\n`;
  }
  const xobjects: Record<string, PDFRef> = {};
  if (o.signature.startsWith("data:image")) {
    try {
      const img = await doc.embedPng(dataUrlToBytes(o.signature));
      const pad = 2;
      const s = Math.min((dw - pad * 2) / img.width, (dh - pad * 2) / img.height);
      const iw = img.width * s;
      const ih = img.height * s;
      xobjects.Sig = img.ref;
      content += `q ${n(iw)} 0 0 ${n(ih)} ${n((dw - iw) / 2)} ${n((dh - ih) / 2)} cm /Sig Do Q\n`;
    } catch {
      /* ignore bad image */
    }
  } else if (o.label) {
    const size = Math.max(6, Math.min(9, dh * 0.3));
    content += `BT /Helv ${n(size)} Tf 0.55 0.55 0.6 rg 4 ${n(dh / 2 - size / 3)} Td (Sign here) Tj ET\n`;
  }
  if (hasBorder) {
    const [R, G, B] = hexToRgb01(f.borderColor);
    content += `${n(bw)} w ${n(R)} ${n(G)} ${n(B)} RG ${n(bw / 2)} ${n(bw / 2)} ${n(dw - bw)} ${n(dh - bw)} re S\n`;
  }
  content += "Q";

  const matrix =
    rot === 90
      ? [0, 1, -1, 0, 0, 0]
      : rot === 180
        ? [-1, 0, 0, -1, 0, 0]
        : rot === 270
          ? [0, -1, 1, 0, 0, 0]
          : [1, 0, 0, 1, 0, 0];

  const ap = ctx.stream(content, {
    Type: "XObject",
    Subtype: "Form",
    BBox: [0, 0, dw, dh],
    Matrix: matrix,
    Resources: {
      Font: { Helv: o.fontRef.ref },
      XObject: xobjects,
    },
  });
  const apRef = ctx.register(ap);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mk: any = {};
  if (f.bg) mk.BG = hexToRgb01(f.bg);
  if (hasBorder) mk.BC = hexToRgb01(f.borderColor);
  if (rot) mk.R = rot;

  const widget = ctx.obj({
    Type: "Annot",
    Subtype: "Widget",
    FT: "Sig",
    T: pdfStr(o.nameStr),
    TU: pdfStr(o.tooltip),
    Rect: [r.x, r.y, r.x + r.width, r.y + r.height],
    F: 4,
    P: pageRef,
    MK: mk,
    AP: { N: apRef },
  });
  const ref = ctx.register(widget);
  page.node.addAnnot(ref);
  form.acroForm.addField(ref);
}
