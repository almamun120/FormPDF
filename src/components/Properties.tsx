import { Copy, Trash2 } from "lucide-react";
import type { Field, FontName, PageInfo } from "../types";
import { DATE_FORMATS, FIELD_META } from "../lib/fields";
import { FIELD_ICONS } from "./icons";

interface Props {
  tab: "props" | "fields";
  setTab: (t: "props" | "fields") => void;
  fields: Field[];
  selected: Field[];
  pageInfos: PageInfo[];
  currentPage: number;
  onChange: (patch: Partial<Field>, key?: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onPick: (f: Field) => void;
}

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 disabled:bg-slate-100 disabled:text-slate-400";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </span>
      {children}
    </label>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-slate-200 px-4 py-4">
      <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-indigo-700">
        {title}
      </h4>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-0.5 text-sm text-slate-700">
      {label}
      <span
        className={`relative inline-block h-6 w-11 flex-none rounded-full transition ${
          checked ? "bg-indigo-600" : "bg-slate-300"
        }`}
      >
        <input
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
            checked ? "left-[22px]" : "left-0.5"
          }`}
        />
      </span>
    </label>
  );
}

function ColorRow({
  label,
  value,
  onChange,
  allowNone,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  allowNone?: boolean;
}) {
  return (
    <Row label={label}>
      <div className="flex items-center gap-2">
        {value ? (
          <>
            <input
              type="color"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              className="h-9 w-12 flex-none cursor-pointer rounded-lg border border-slate-300 bg-white p-0.5"
            />
            <input
              className={inputCls}
              value={value}
              onChange={(e) => {
                const v = e.target.value;
                if (/^#[0-9a-fA-F]{6}$/.test(v)) onChange(v);
              }}
              maxLength={7}
              spellCheck={false}
            />
            {allowNone && (
              <button
                type="button"
                onClick={() => onChange("")}
                className="flex-none rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                None
              </button>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={() => onChange("#ffffff")}
            className="w-full rounded-lg border border-dashed border-slate-300 px-3 py-2 text-left text-sm text-slate-500 hover:bg-slate-50"
          >
            Transparent · tap to set a color
          </button>
        )}
      </div>
    </Row>
  );
}

function Num({
  value,
  onChange,
  min,
  max,
  step,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <input
      type="number"
      className={inputCls}
      value={Number.isFinite(value) ? Math.round(value * 10) / 10 : 0}
      min={min}
      max={max}
      step={step ?? 1}
      inputMode="decimal"
      onChange={(e) => {
        const v = parseFloat(e.target.value);
        if (Number.isFinite(v)) onChange(v);
      }}
    />
  );
}

export default function Properties(p: Props) {
  const sel = p.selected;
  const f = sel[0];
  const multi = sel.length > 1;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-none border-b border-slate-200 bg-slate-50 px-2 pt-2">
        {(["props", "fields"] as const).map((t) => (
          <button
            key={t}
            onClick={() => p.setTab(t)}
            className={`flex-1 rounded-t-lg px-3 py-2 text-sm font-semibold transition ${
              p.tab === t
                ? "border-x border-t border-slate-200 bg-white text-indigo-700"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            {t === "props" ? "Properties" : `Fields (${p.fields.length})`}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-white">
        {p.tab === "fields" ? (
          <FieldList {...p} />
        ) : !f ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              {(() => {
                const I = FIELD_ICONS.text;
                return <I size={22} />;
              })()}
            </div>
            <p className="font-semibold text-slate-700">No field selected</p>
            <p className="mt-1">
              Add a field from the toolbar, then tap it to edit its properties.
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-indigo-50/60 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-indigo-900">
                {(() => {
                  const I = FIELD_ICONS[f.type];
                  return <I size={16} />;
                })()}
                <span className="truncate">
                  {multi ? `${sel.length} fields selected` : FIELD_META[f.type].label + " field"}
                </span>
              </div>
              <div className="flex gap-1">
                <button
                  onClick={p.onDuplicate}
                  title="Duplicate"
                  className="rounded-lg p-2 text-slate-600 hover:bg-white"
                >
                  <Copy size={16} />
                </button>
                <button
                  onClick={p.onDelete}
                  title="Delete"
                  className="rounded-lg p-2 text-red-600 hover:bg-white"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>

            {!multi && (
              <Section title="General">
                <Row label={f.type === "radio" ? "Group name" : "Field name"}>
                  <input
                    className={inputCls}
                    value={f.name}
                    onChange={(e) => p.onChange({ name: e.target.value }, "name")}
                    spellCheck={false}
                  />
                </Row>
                {f.type !== "radio" &&
                  p.fields.some((o) => o.id !== f.id && o.name === f.name) && (
                    <p className="-mt-1 text-xs text-amber-600">
                      Another field has this name. A suffix will be added on export.
                    </p>
                  )}
                {f.type === "radio" && (
                  <Row label="Option value">
                    <input
                      className={inputCls}
                      value={f.exportValue}
                      onChange={(e) => p.onChange({ exportValue: e.target.value }, "ev")}
                    />
                  </Row>
                )}
                <Row label="Tooltip">
                  <input
                    className={inputCls}
                    value={f.tooltip}
                    placeholder="Shown on hover in PDF readers"
                    onChange={(e) => p.onChange({ tooltip: e.target.value }, "tip")}
                  />
                </Row>
              </Section>
            )}

            <Section title="Behavior">
              <Toggle label="Required" checked={f.required} onChange={(v) => p.onChange({ required: v })} />
              <Toggle label="Read-only" checked={f.readOnly} onChange={(v) => p.onChange({ readOnly: v })} />
              {(f.type === "checkbox" || f.type === "radio") && (
                <Toggle
                  label="Checked by default"
                  checked={f.checked}
                  onChange={(v) => p.onChange({ checked: v })}
                />
              )}
              {!multi && (f.type === "text" || f.type === "multiline" || f.type === "number") && (
                <Row label="Default value">
                  {f.type === "multiline" ? (
                    <textarea
                      rows={3}
                      className={inputCls}
                      value={f.defaultValue}
                      onChange={(e) => p.onChange({ defaultValue: e.target.value }, "dv")}
                    />
                  ) : (
                    <input
                      className={inputCls}
                      type={f.type === "number" ? "number" : "text"}
                      value={f.defaultValue}
                      onChange={(e) => p.onChange({ defaultValue: e.target.value }, "dv")}
                    />
                  )}
                </Row>
              )}
              {!multi && f.type === "date" && (
                <>
                  <Row label="Default date">
                    <input
                      type="date"
                      className={inputCls}
                      value={f.defaultValue}
                      onChange={(e) => p.onChange({ defaultValue: e.target.value })}
                    />
                  </Row>
                  <Row label="Date format">
                    <select
                      className={inputCls}
                      value={f.dateFormat}
                      onChange={(e) => p.onChange({ dateFormat: e.target.value })}
                    >
                      {DATE_FORMATS.map((d) => (
                        <option key={d}>{d}</option>
                      ))}
                    </select>
                  </Row>
                </>
              )}
              {!multi && f.type === "dropdown" && (
                <>
                  <Row label="Options (one per line)">
                    <textarea
                      rows={5}
                      className={inputCls}
                      value={f.options.join("\n")}
                      onChange={(e) => p.onChange({ options: e.target.value.split("\n") }, "opts")}
                    />
                  </Row>
                  <Row label="Default selection">
                    <select
                      className={inputCls}
                      value={f.defaultValue}
                      onChange={(e) => p.onChange({ defaultValue: e.target.value })}
                    >
                      <option value="">(none)</option>
                      {f.options
                        .filter((o) => o.trim())
                        .map((o, i) => (
                          <option key={i} value={o}>
                            {o}
                          </option>
                        ))}
                    </select>
                  </Row>
                </>
              )}
              {(f.type === "text" || f.type === "multiline") && (
                <Row label="Max length (0 = unlimited)">
                  <Num value={f.maxLength} min={0} onChange={(v) => p.onChange({ maxLength: Math.max(0, Math.round(v)) }, "ml")} />
                </Row>
              )}
            </Section>

            <Section title="Appearance">
              {f.type !== "checkbox" && f.type !== "radio" && f.type !== "signature" && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <Row label="Font">
                      <select
                        className={inputCls}
                        value={f.font}
                        onChange={(e) => p.onChange({ font: e.target.value as FontName })}
                      >
                        <option value="Helvetica">Helvetica</option>
                        <option value="TimesRoman">Times</option>
                        <option value="Courier">Courier</option>
                      </select>
                    </Row>
                    <Row label="Size (0=auto)">
                      <Num value={f.fontSize} min={0} max={72} onChange={(v) => p.onChange({ fontSize: Math.max(0, v) }, "fs")} />
                    </Row>
                  </div>
                  <Row label="Alignment">
                    <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
                      {(["Left", "Center", "Right"] as const).map((n, i) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => p.onChange({ align: i as 0 | 1 | 2 })}
                          className={`rounded-md py-1.5 text-xs font-semibold ${
                            f.align === i ? "bg-white text-indigo-700 shadow" : "text-slate-600"
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </Row>
                </>
              )}
              <ColorRow label={f.type === "checkbox" || f.type === "radio" ? "Mark color" : "Text color"} value={f.color} onChange={(v) => p.onChange({ color: v || "#000000" }, "color")} />
              <ColorRow label="Background" value={f.bg} allowNone onChange={(v) => p.onChange({ bg: v }, "bg")} />
              <ColorRow
                label="Border color"
                value={f.borderColor}
                allowNone
                onChange={(v) =>
                  p.onChange(
                    v ? { borderColor: v, borderWidth: f.borderWidth || 1 } : { borderColor: "", borderWidth: 0 },
                    "bc"
                  )
                }
              />
              {f.borderColor && (
                <Row label={`Border width · ${f.borderWidth}pt`}>
                  <input
                    type="range"
                    min={1}
                    max={6}
                    step={1}
                    value={f.borderWidth}
                    onChange={(e) => p.onChange({ borderWidth: parseInt(e.target.value) }, "bw")}
                    className="w-full accent-indigo-600"
                  />
                </Row>
              )}
            </Section>

            {!multi && (
              <Section title="Position & size (pt)">
                <div className="grid grid-cols-2 gap-3">
                  <Row label="X">
                    <Num value={f.x} onChange={(v) => p.onChange({ x: v }, "x")} />
                  </Row>
                  <Row label="Y">
                    <Num value={f.y} onChange={(v) => p.onChange({ y: v }, "y")} />
                  </Row>
                  <Row label="Width">
                    <Num value={f.w} min={8} onChange={(v) => p.onChange({ w: Math.max(8, v) }, "w")} />
                  </Row>
                  <Row label="Height">
                    <Num value={f.h} min={8} onChange={(v) => p.onChange({ h: Math.max(8, v) }, "h")} />
                  </Row>
                </div>
              </Section>
            )}
            <div className="h-6" />
          </>
        )}
      </div>
    </div>
  );
}

function FieldList(p: Props) {
  if (!p.fields.length)
    return (
      <div className="px-6 py-12 text-center text-sm text-slate-500">
        No fields yet. Add one from the toolbar.
      </div>
    );
  const sorted = [...p.fields].sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
  let lastPage = -1;
  return (
    <ul className="py-1">
      {sorted.map((f) => {
        const I = FIELD_ICONS[f.type];
        const head = f.page !== lastPage;
        lastPage = f.page;
        const active = p.selected.some((s) => s.id === f.id);
        return (
          <li key={f.id}>
            {head && (
              <div className="bg-slate-50 px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Page {f.page + 1}
              </div>
            )}
            <button
              onClick={() => p.onPick(f)}
              className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm ${
                active ? "bg-indigo-50 text-indigo-900" : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              <I size={16} className="flex-none text-indigo-600" />
              <span className="min-w-0 flex-1 truncate font-medium">
                {f.name}
                {f.type === "radio" && <span className="text-slate-400"> · {f.exportValue}</span>}
              </span>
              <span className="flex-none text-xs text-slate-400">{FIELD_META[f.type].label}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
