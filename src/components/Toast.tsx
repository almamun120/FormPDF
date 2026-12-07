import { useCallback, useRef, useState } from "react";

export function useToast() {
  const [msg, setMsg] = useState<{ text: string; kind: "ok" | "err" } | null>(
    null
  );
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((text: string, kind: "ok" | "err" = "ok") => {
    setMsg({ text, kind });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(null), kind === "err" ? 6000 : 2800);
  }, []);
  const node = msg ? (
    <div className="pointer-events-none fixed inset-x-0 top-16 z-[100] flex justify-center px-4">
      <div
        className={`pointer-events-auto max-w-md rounded-xl px-4 py-2.5 text-sm font-medium shadow-xl ${
          msg.kind === "err"
            ? "bg-red-600 text-white"
            : "bg-slate-900 text-white"
        }`}
        role="status"
      >
        {msg.text}
      </div>
    </div>
  ) : null;
  return [node, show] as const;
}
