import { useEffect, useRef, useState } from "react";
import { Eraser, Check, X } from "lucide-react";

interface Props {
  onCancel: () => void;
  onApply: (dataUrl: string) => void;
}

export default function SignaturePad({ onCancel, onApply }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const bounds = useRef({ x0: 1e9, y0: 1e9, x1: -1, y1: -1 });
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const c = ref.current!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = c.getBoundingClientRect();
    c.width = r.width * dpr;
    c.height = r.height * dpr;
    const ctx = c.getContext("2d")!;
    ctx.scale(dpr, dpr);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0b1b4d";
    ctx.lineWidth = 2.6;
  }, []);

  const pos = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const grow = (p: { x: number; y: number }) => {
    const b = bounds.current;
    b.x0 = Math.min(b.x0, p.x);
    b.y0 = Math.min(b.y0, p.y);
    b.x1 = Math.max(b.x1, p.x);
    b.y1 = Math.max(b.y1, p.y);
  };

  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drawing.current = true;
    const p = pos(e);
    last.current = p;
    grow(p);
    const ctx = ref.current!.getContext("2d")!;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.2, 0, Math.PI * 2);
    ctx.fillStyle = "#0b1b4d";
    ctx.fill();
    setEmpty(false);
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current || !last.current) return;
    const p = pos(e);
    const ctx = ref.current!.getContext("2d")!;
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
    grow(p);
  };
  const up = () => {
    drawing.current = false;
    last.current = null;
  };
  const clear = () => {
    const c = ref.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    bounds.current = { x0: 1e9, y0: 1e9, x1: -1, y1: -1 };
    setEmpty(true);
  };
  const apply = () => {
    const c = ref.current!;
    const dpr = c.width / c.getBoundingClientRect().width;
    const b = bounds.current;
    const pad = 6;
    const sx = Math.max(0, (b.x0 - pad) * dpr);
    const sy = Math.max(0, (b.y0 - pad) * dpr);
    const sw = Math.min(c.width - sx, (b.x1 - b.x0 + pad * 2) * dpr);
    const sh = Math.min(c.height - sy, (b.y1 - b.y0 + pad * 2) * dpr);
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.floor(sw));
    out.height = Math.max(1, Math.floor(sh));
    out.getContext("2d")!.drawImage(c, sx, sy, sw, sh, 0, 0, out.width, out.height);
    onApply(out.toDataURL("image/png"));
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4">
      <div className="w-full max-w-xl rounded-t-2xl bg-white p-4 shadow-2xl sm:rounded-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900">Draw your signature</h3>
          <button
            onClick={onCancel}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        <div className="relative overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-slate-50">
          <canvas
            ref={ref}
            className="block h-48 w-full touch-none sm:h-56"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
          />
          {empty && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">
              Sign here with your finger or mouse
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-6 bottom-10 border-b border-slate-300" />
        </div>
        <div className="mt-4 flex items-center justify-between gap-3">
          <button
            onClick={clear}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Eraser size={16} /> Clear
          </button>
          <button
            onClick={apply}
            disabled={empty}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow hover:bg-indigo-700 disabled:opacity-40"
          >
            <Check size={16} /> Apply signature
          </button>
        </div>
      </div>
    </div>
  );
}
